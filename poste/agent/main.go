// Studio 33 — agent du poste de travail.
//
// Ce qu'il fait : il note quel logiciel professionnel est utilise et sur quel
// fichier, distingue le temps actif du temps sans saisie, repere les fichiers
// de travail crees, modifies ou supprimes, et transmet ces informations au
// serveur du cabinet. Sans Internet, il garde tout et l'envoie plus tard.
//
// Ce qu'il ne fait pas : aucune touche du clavier n'est lue, aucune image de
// l'ecran n'est prise, aucun site web ni programme personnel n'est nomme,
// aucun fichier n'est modifie, deplace ou supprime.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

type Config struct {
	URL      string   `json:"url"`
	Jeton    string   `json:"jeton"`
	Nom      string   `json:"nom"` // la personne a qui le poste est rattache
	Reglages Reglages `json:"reglages"`
}

func dossierAgent() string {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		base, _ = os.UserConfigDir()
	}
	return filepath.Join(base, "Studio33", "Poste")
}

func lireConfig(dossier string) (Config, error) {
	var c Config
	b, err := os.ReadFile(filepath.Join(dossier, "config.json"))
	if err != nil {
		return c, err
	}
	err = json.Unmarshal(b, &c)
	return c, err
}

func ecrireConfig(dossier string, c Config) error {
	b, _ := json.MarshalIndent(c, "", "  ")
	return ecrireAtomique(filepath.Join(dossier, "config.json"), b)
}

var (
	muReglages     sync.RWMutex
	reglagesActifs Reglages
)

func logicielsActifs() map[string]string {
	muReglages.RLock()
	defer muReglages.RUnlock()
	return reglagesActifs.Logiciels // nil = liste par defaut
}

// journal : petit fichier texte local, lisible par la personne, qui dit ce
// que l'agent a fait. Remis a zero au-dela de 1 Mo.
func journal(dossier, format string, a ...any) {
	chemin := filepath.Join(dossier, "journal.txt")
	if info, err := os.Stat(chemin); err == nil && info.Size() > 1<<20 {
		_ = os.Remove(chemin)
	}
	f, err := os.OpenFile(chemin, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return
	}
	defer f.Close()
	fmt.Fprintf(f, "%s  %s\r\n", time.Now().Format("2006-01-02 15:04:05"), fmt.Sprintf(format, a...))
}

var reCode = regexp.MustCompile(`(?i)S33-Poste-([A-Z0-9]{8})`)

// CodeDuNom lit le code d'installation dans le nom du fichier telecharge
// (« S33-Poste-K7M2QX4D.exe », « S33-Poste-K7M2QX4D (1).exe »).
func CodeDuNom(nom string) string {
	if m := reCode.FindStringSubmatch(filepath.Base(nom)); m != nil {
		return strings.ToUpper(m[1])
	}
	return ""
}

// DossiersParDefaut : le dossier de la personne (Bureau, Documents...) et les
// autres disques internes. Le cabinet peut regler la liste poste par poste.
func DossiersParDefaut() []string {
	var d []string
	if p := os.Getenv("USERPROFILE"); p != "" {
		d = append(d, p)
	}
	return append(d, disquesFixes()...)
}

const titre = "Studio 33 — Suivi du poste"

const notice = `Ce programme relie cet ordinateur au compte de %s dans Studio 33 Manager.

Ce qu'il transmet au cabinet :
  • le logiciel professionnel utilisé (Archicad, AutoCAD, SketchUp, Lumion, Enscape…) et le nom du fichier ouvert ;
  • le temps actif et le temps sans saisie ;
  • le nom, l'emplacement, la taille et la date des fichiers de travail (PLN, DWG, SKP, PDF…) créés, modifiés ou supprimés.

Ce qu'il ne fait jamais :
  • lire ce qui est tapé au clavier ;
  • prendre une image de l'écran ;
  • nommer un site web ou un programme personnel (ils sont comptés « autre », sans détail) ;
  • modifier, déplacer ou supprimer un fichier.

Chacune voit dans l'application (Équipe → Mon poste) ce qui a été transmis pour elle.
Le dossier Téléchargements n'est pas parcouru.

Installer sur cet ordinateur ?`

func installer(source string) error {
	code := CodeDuNom(source)
	if code == "" {
		if b, err := os.ReadFile(filepath.Join(filepath.Dir(source), "code.txt")); err == nil {
			code = CodeDuNom("S33-Poste-" + strings.TrimSpace(string(b)))
		}
	}
	if code == "" {
		return errors.New("ce fichier ne porte pas de code d'installation.\n\nTéléchargez-le depuis l'application : Équipe → Postes → Ajouter un poste.")
	}
	srv := &Serveur{URL: URLParDefaut}
	nom, err := srv.Verifier(code)
	if err != nil {
		return fmt.Errorf("code d'installation refusé : %v\n\nUn code sert une seule fois et dure 48 heures. Demandez-en un nouveau.", err)
	}
	if !message(titre, fmt.Sprintf(notice, nom), true) {
		return nil // la personne a refuse : rien n'est installe, le code reste valable
	}
	machine, _ := os.Hostname()
	jeton, err := srv.Enroler(code, machine)
	if err != nil {
		return fmt.Errorf("le serveur n'a pas pu relier ce poste : %v", err)
	}
	dossier := dossierAgent()
	if err := os.MkdirAll(dossier, 0o700); err != nil {
		return err
	}
	dest := filepath.Join(dossier, "S33-Poste.exe")
	if !strings.EqualFold(source, dest) {
		if err := copier(source, dest); err != nil {
			return fmt.Errorf("copie impossible (%v). Si une ancienne version tourne, redémarrez l'ordinateur puis recommencez avec un nouveau code.", err)
		}
	}
	if err := ecrireConfig(dossier, Config{URL: URLParDefaut, Jeton: jeton, Nom: nom}); err != nil {
		return err
	}
	_ = os.WriteFile(filepath.Join(dossier, "Désinstaller.cmd"),
		[]byte("@echo off\r\n\"%~dp0S33-Poste.exe\" desinstaller\r\n"), 0o600)
	if err := demarrageAuto(dest, true); err != nil {
		return fmt.Errorf("inscription au démarrage de Windows impossible : %v", err)
	}
	journal(dossier, "Installation : poste relié au compte de %s", nom)
	if err := lancerDetache(dest, "tourner"); err != nil {
		return fmt.Errorf("installé, mais le démarrage a échoué (%v). Redémarrez l'ordinateur.", err)
	}
	message(titre, "Installation terminée.\n\nLe suivi démarre maintenant et à chaque ouverture de Windows.\nPour le retirer : dossier "+dossier+" → Désinstaller.", false)
	return nil
}

func copier(source, dest string) error {
	in, err := os.Open(source)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dest)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

func desinstaller() {
	dossier := dossierAgent()
	exe := filepath.Join(dossier, "S33-Poste.exe")
	_ = demarrageAuto(exe, false)
	for _, f := range []string{"config.json", "etat.json", "file.json"} {
		_ = os.Remove(filepath.Join(dossier, f))
	}
	journal(dossier, "Désinstallation demandée sur ce poste")
	message(titre, "Le suivi est retiré de cet ordinateur : il ne démarrera plus et n'enverra plus rien.\n\nIl s'arrête complètement au prochain redémarrage de Windows. Le cabinet en est informé par l'absence de signal.", false)
}

// tourner : la boucle de fond.
func tourner(dossier string, cfg Config, fin <-chan struct{}) {
	srv := &Serveur{URL: cfg.URL, Jeton: cfg.Jeton}
	file := OuvrirFile(filepath.Join(dossier, "file.json"))
	suivi := NouveauSuivi()
	cheminEtat := filepath.Join(dossier, "etat.json")
	if b, err := os.ReadFile(cheminEtat); err == nil {
		_ = json.Unmarshal(b, suivi)
		if suivi.Fichiers == nil {
			suivi.Fichiers = map[string]*EtatFichier{}
		}
	}
	muReglages.Lock()
	reglagesActifs = cfg.Reglages
	muReglages.Unlock()

	agg := NouvelAgregateur()
	etat := Etat{}
	mesure := time.NewTicker(10 * time.Second)
	minute := time.NewTicker(time.Minute)
	defer mesure.Stop()
	defer minute.Stop()
	var dernierParcours, dernierBattement time.Time
	journal(dossier, "Démarrage (version %s)", Version)

	enPause := func() bool {
		muReglages.RLock()
		defer muReglages.RUnlock()
		return reglagesActifs.Pause
	}
	ranger := func(tout bool) {
		var evts []Evenement
		for _, t := range agg.Terminees(time.Now(), tout) {
			t := t
			evts = append(evts, Evenement{Type: "activite", Tranche: &t})
		}
		if err := file.Ajouter(evts...); err != nil {
			etat.DerniereErr = "écriture locale : " + err.Error()
		}
	}

	for {
		select {
		case <-fin:
			ranger(true)
			return
		case t := <-mesure.C:
			if enPause() {
				continue
			}
			exe, titreFenetre := premierPlan()
			logiciel := Logiciel(exe, logicielsActifs())
			fichier := ""
			if logiciel != "" {
				fichier = FichierDuTitre(titreFenetre)
			}
			agg.Ajouter(Mesure{Quand: t, Logiciel: logiciel, Fichier: fichier, Inactif: inactifDepuis()})
		case t := <-minute.C:
			ranger(false)
			if !enPause() && t.Sub(dernierParcours) >= 10*time.Minute {
				dernierParcours = t
				muReglages.RLock()
				dossiers, exts := reglagesActifs.Dossiers, reglagesActifs.Extensions
				muReglages.RUnlock()
				if len(dossiers) == 0 {
					dossiers = DossiersParDefaut()
				}
				changements, erreurs := suivi.Parcourir(dossiers, exts, time.Now())
				etat.ErreursLect = erreurs
				etat.FichiersSuivi = len(suivi.Fichiers)
				var evts []Evenement
				for i := range changements {
					evts = append(evts, Evenement{Type: "fichier", Fichier: &changements[i]})
				}
				if err := file.Ajouter(evts...); err != nil {
					etat.DerniereErr = "écriture locale : " + err.Error()
				}
				if b, err := json.Marshal(suivi); err == nil {
					_ = ecrireAtomique(cheminEtat, b)
				}
				if n := len(changements); n > 0 {
					journal(dossier, "Fichiers : %d changement(s) relevé(s)", n)
				}
			}
			if n, err := Vider(srv, file); err != nil {
				if errors.Is(err, ErrRevoque) {
					journal(dossier, "Arrêt : %v", err)
					return
				}
				etat.DerniereErr = "envoi : " + err.Error()
			} else if n > 0 {
				etat.DerniereErr = ""
				journal(dossier, "Envoi : %d information(s) transmise(s)", n)
			}
			if t.Sub(dernierBattement) >= 5*time.Minute {
				etat.EnAttente, etat.Perdus = file.Longueur(), file.Perdus
				r, err := srv.Battement(etat)
				if errors.Is(err, ErrRevoque) {
					journal(dossier, "Arrêt : %v", err)
					return
				}
				if err == nil {
					dernierBattement = t
					muReglages.Lock()
					reglagesActifs = r
					muReglages.Unlock()
					cfg.Reglages = r
					_ = ecrireConfig(dossier, cfg)
				}
			}
		}
	}
}

func main() {
	soi, _ := os.Executable()
	commande := ""
	if len(os.Args) > 1 {
		commande = os.Args[1]
	}
	dossier := dossierAgent()
	switch commande {
	case "desinstaller":
		desinstaller()
	case "tourner":
		if !instanceUnique() {
			return
		}
		cfg, err := lireConfig(dossier)
		if err != nil || cfg.Jeton == "" {
			return
		}
		tourner(dossier, cfg, nil)
	default:
		// Double-clic sur le fichier telecharge : installation
		if err := installer(soi); err != nil {
			message(titre, "Installation interrompue.\n\n"+err.Error(), false)
		}
	}
}
