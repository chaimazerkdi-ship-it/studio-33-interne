package main

import (
	"crypto/sha256"
	"encoding/hex"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Extensions suivies : fichiers de travail et livrables. Les images ne sont
// pas suivies (trop de photos personnelles possibles sur un poste).
var extensionsParDefaut = []string{
	"pln", "pla", "tpl", "mod", "dwg", "dxf", "skp", "layout", "pdf", "ifc", "bimx", "rvt", "3dm",
}

// Dossiers jamais parcourus : systeme, programmes, donnees d'applications,
// telechargements (souvent personnels), corbeille, copies de synchronisation.
var dossiersIgnores = map[string]bool{
	"windows": true, "program files": true, "program files (x86)": true, "programdata": true,
	"appdata": true, "$recycle.bin": true, "system volume information": true,
	"downloads": true, "téléchargements": true, "telechargements": true,
	"node_modules": true, ".git": true, "onedrivetemp": true, "recovery": true,
	"perflogs": true, "msocache": true, "intel": true, "amd": true, "nvidia": true,
}

const (
	// Un fichier n'est lu que s'il n'a pas bouge depuis ce delai : jamais
	// pendant qu'Archicad ou AutoCAD est en train de l'enregistrer.
	DelaiStable = 90 * time.Second
	// Au-dela, pas d'empreinte (lecture trop longue)
	TailleMaxEmpreinte = 3 << 30
)

type EtatFichier struct {
	Taille    int64  `json:"t"`
	Modif     int64  `json:"m"`           // secondes Unix
	Empreinte string `json:"e,omitempty"` // SHA-256 de la derniere version signalee
	Attente   string `json:"a,omitempty"` // "cree" ou "modifie" : a signaler quand il sera stable
}

type EvenementFichier struct {
	Action    string    `json:"action"` // inventaire, cree, modifie, supprime
	Chemin    string    `json:"chemin"`
	Taille    int64     `json:"taille"`
	Modif     time.Time `json:"modifie_le"`
	Empreinte string    `json:"empreinte,omitempty"`
}

type Suivi struct {
	Fichiers map[string]*EtatFichier `json:"fichiers"`
	Initial  bool                    `json:"initial"` // le premier inventaire est fait
	// Ouvre un fichier sans gener le logiciel qui l'utilise (voir win_windows.go)
	ouvrir func(string) (io.ReadCloser, error)
}

func NouveauSuivi() *Suivi {
	return &Suivi{Fichiers: map[string]*EtatFichier{}, ouvrir: ouvrirPartage}
}

func extensionSuivie(nom string, exts []string) bool {
	e := strings.ToLower(strings.TrimPrefix(filepath.Ext(nom), "."))
	if e == "" {
		return false
	}
	for _, x := range exts {
		if e == x {
			return true
		}
	}
	return false
}

// Parcourir compare les dossiers a l'etat connu et rend ce qui a change.
// Il ne modifie, ne deplace et ne supprime jamais rien sur le disque.
// erreurs : fichiers qu'on n'a pas pu lire cette fois (reessayes au prochain passage).
func (s *Suivi) Parcourir(dossiers, exts []string, maintenant time.Time) (evts []EvenementFichier, erreurs int) {
	if len(exts) == 0 {
		exts = extensionsParDefaut
	}
	if s.ouvrir == nil {
		s.ouvrir = ouvrirPartage
	}
	vus := map[string]bool{}
	var racinesOk []string
	for _, racine := range dossiers {
		racine = filepath.Clean(racine)
		if info, err := os.Stat(racine); err != nil || !info.IsDir() {
			continue // disque debranche : on ne conclut rien pour ses fichiers
		}
		racinesOk = append(racinesOk, racine)
		_ = filepath.WalkDir(racine, func(chemin string, d fs.DirEntry, err error) error {
			if err != nil {
				if d != nil && d.IsDir() {
					return filepath.SkipDir
				}
				return nil
			}
			nom := d.Name()
			if d.IsDir() {
				if chemin != racine && (dossiersIgnores[strings.ToLower(nom)] || strings.HasPrefix(nom, ".")) {
					return filepath.SkipDir
				}
				return nil
			}
			if !d.Type().IsRegular() || strings.HasPrefix(nom, "~$") || !extensionSuivie(nom, exts) {
				return nil
			}
			info, err := d.Info()
			if err != nil {
				return nil
			}
			vus[chemin] = true
			taille, modif := info.Size(), info.ModTime().Unix()
			e := s.Fichiers[chemin]
			switch {
			case e == nil && !s.Initial:
				s.Fichiers[chemin] = &EtatFichier{Taille: taille, Modif: modif}
				evts = append(evts, EvenementFichier{Action: "inventaire", Chemin: chemin, Taille: taille, Modif: info.ModTime().UTC()})
				return nil
			case e == nil:
				e = &EtatFichier{Taille: taille, Modif: modif, Attente: "cree"}
				s.Fichiers[chemin] = e
			case e.Taille != taille || e.Modif != modif:
				e.Taille, e.Modif = taille, modif
				if e.Attente == "" {
					e.Attente = "modifie"
				}
			}
			if e.Attente == "" || maintenant.Sub(info.ModTime()) < DelaiStable {
				return nil
			}
			empreinte := ""
			if taille <= TailleMaxEmpreinte {
				h, err := s.empreinte(chemin)
				if err != nil {
					erreurs++
					return nil // verrouille pour l'instant : au prochain passage
				}
				// Le fichier a-t-il bouge pendant la lecture ?
				if i2, err := os.Stat(chemin); err != nil || i2.Size() != taille || i2.ModTime().Unix() != modif {
					return nil
				}
				empreinte = h
			}
			if e.Attente == "modifie" && empreinte != "" && empreinte == e.Empreinte {
				e.Attente = "" // date changee, contenu identique : rien a dire
				return nil
			}
			evts = append(evts, EvenementFichier{Action: e.Attente, Chemin: chemin, Taille: taille, Modif: info.ModTime().UTC(), Empreinte: empreinte})
			e.Empreinte, e.Attente = empreinte, ""
			return nil
		})
	}
	for chemin := range s.Fichiers {
		if vus[chemin] {
			continue
		}
		for _, r := range racinesOk {
			if chemin == r || strings.HasPrefix(chemin, r+string(filepath.Separator)) {
				evts = append(evts, EvenementFichier{Action: "supprime", Chemin: chemin, Modif: maintenant.UTC()})
				delete(s.Fichiers, chemin)
				break
			}
		}
	}
	if len(racinesOk) > 0 {
		s.Initial = true
	}
	return evts, erreurs
}

func (s *Suivi) empreinte(chemin string) (string, error) {
	f, err := s.ouvrir(chemin)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}
