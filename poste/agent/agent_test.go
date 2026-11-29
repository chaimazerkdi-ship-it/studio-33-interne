package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestLogiciel(t *testing.T) {
	cas := map[string]string{
		`C:\Program Files\GRAPHISOFT\ARCHICAD 26\Archicad.exe`: "Archicad",
		`C:\Program Files\Autodesk\AutoCAD 2022\acad.exe`:      "AutoCAD",
		`SKETCHUP.EXE`: "SketchUp",
		`C:\Program Files\Google\Chrome\Application\chrome.exe`: "",
		`C:\Windows\explorer.exe`:                               "",
		``:                                                      "",
	}
	for exe, attendu := range cas {
		if r := Logiciel(exe, nil); r != attendu {
			t.Errorf("Logiciel(%q) = %q, attendu %q", exe, r, attendu)
		}
	}
	if r := Logiciel("revit.exe", map[string]string{"revit.exe": "Revit"}); r != "Revit" {
		t.Errorf("liste du serveur ignorée : %q", r)
	}
}

func TestFichierDuTitre(t *testing.T) {
	cas := map[string]string{
		"Villa Tamraght.pln - Archicad 26":                       "Villa Tamraght.pln",
		"Villa Tamraght - Archicad 26":                           "Villa Tamraght",
		"Sans titre - Archicad 26":                               "",
		"Autodesk AutoCAD 2022 - [Plan RDC.dwg]":                 "Plan RDC.dwg",
		`Autodesk AutoCAD 2022 - [D:\Projets\Riad\Plan RDC.dwg]`: "Plan RDC.dwg",
		"Autodesk AutoCAD 2022 - [Dessin1.dwg]":                  "",
		"Maison Aourir.skp - SketchUp Pro 2022":                  "Maison Aourir.skp",
		"Sans titre - SketchUp Pro 2022":                         "",
		"Lumion Pro 12":                                          "",
		"Façade - R+2 - Archicad 26":                             "Façade",
		"":                                                       "",
		"[3. Étage] Immeuble Hay Salam.pln - Archicad 26":        "Immeuble Hay Salam.pln",
	}
	for titre, attendu := range cas {
		if r := FichierDuTitre(titre); r != attendu {
			t.Errorf("FichierDuTitre(%q) = %q, attendu %q", titre, r, attendu)
		}
	}
}

func TestAgregateur(t *testing.T) {
	a := NouvelAgregateur()
	t0 := time.Date(2026, 11, 30, 9, 0, 0, 0, time.UTC)
	// 2 min actives sur Archicad, 1 min sans saisie, 1 min sur un autre programme
	for i := 0; i <= 12; i++ {
		a.Ajouter(Mesure{Quand: t0.Add(time.Duration(i) * 10 * time.Second), Logiciel: "Archicad", Fichier: "Villa.pln"})
	}
	for i := 13; i <= 18; i++ {
		a.Ajouter(Mesure{Quand: t0.Add(time.Duration(i) * 10 * time.Second), Logiciel: "Archicad", Fichier: "Villa.pln", Inactif: 4 * time.Minute})
	}
	for i := 19; i <= 24; i++ {
		a.Ajouter(Mesure{Quand: t0.Add(time.Duration(i) * 10 * time.Second), Logiciel: "", Fichier: "ne doit pas sortir"})
	}
	if n := len(a.Terminees(t0.Add(4*time.Minute), false)); n != 0 {
		t.Fatalf("tranche rendue avant la fin des 5 minutes : %d", n)
	}
	tr := a.Terminees(t0.Add(5*time.Minute), false)
	if len(tr) != 2 {
		t.Fatalf("attendu 2 tranches, reçu %d : %+v", len(tr), tr)
	}
	if tr[0].Logiciel != "Archicad" || tr[0].ActifS != 120 || tr[0].InactifS != 60 || tr[0].Fichier != "Villa.pln" {
		t.Errorf("tranche Archicad fausse : %+v", tr[0])
	}
	if tr[1].Logiciel != "autre" || tr[1].Fichier != "" || tr[1].ActifS != 60 {
		t.Errorf("un programme hors liste doit sortir « autre », sans nom : %+v", tr[1])
	}
	if n := len(a.Terminees(t0.Add(time.Hour), true)); n != 0 {
		t.Errorf("tranches rendues deux fois : %d", n)
	}
}

func TestAgregateurVeille(t *testing.T) {
	a := NouvelAgregateur()
	t0 := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	a.Ajouter(Mesure{Quand: t0, Logiciel: "Archicad"})
	// L'ordinateur a dormi deux heures : rien ne doit etre credite
	a.Ajouter(Mesure{Quand: t0.Add(2 * time.Hour), Logiciel: "Archicad"})
	if tr := a.Terminees(t0.Add(3*time.Hour), true); len(tr) != 0 {
		t.Errorf("temps crédité pendant la veille : %+v", tr)
	}
}

func ecrire(t *testing.T, chemin, contenu string, age time.Duration) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(chemin), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(chemin, []byte(contenu), 0o644); err != nil {
		t.Fatal(err)
	}
	quand := time.Now().Add(-age)
	if err := os.Chtimes(chemin, quand, quand); err != nil {
		t.Fatal(err)
	}
}

func actions(evts []EvenementFichier) map[string]string {
	m := map[string]string{}
	for _, e := range evts {
		m[filepath.Base(e.Chemin)] = e.Action
	}
	return m
}

func TestSuiviFichiers(t *testing.T) {
	d := t.TempDir()
	vieux := 10 * time.Minute
	ecrire(t, filepath.Join(d, "Projets", "Villa", "Villa.pln"), "v1", vieux)
	ecrire(t, filepath.Join(d, "Projets", "Villa", "notes.txt"), "x", vieux)
	ecrire(t, filepath.Join(d, "Downloads", "releve-banque.pdf"), "x", vieux)
	ecrire(t, filepath.Join(d, "AppData", "Local", "cache.pdf"), "x", vieux)
	s := NouveauSuivi()

	evts, _ := s.Parcourir([]string{d}, nil, time.Now())
	if a := actions(evts); len(a) != 1 || a["Villa.pln"] != "inventaire" {
		t.Fatalf("premier passage : attendu le seul PLN en inventaire, reçu %v", a)
	}

	// Rien n'a change
	if evts, _ = s.Parcourir([]string{d}, nil, time.Now()); len(evts) != 0 {
		t.Fatalf("aucun changement attendu, reçu %v", actions(evts))
	}

	// Un fichier en cours d'enregistrement (date toute recente) n'est pas lu
	pln := filepath.Join(d, "Projets", "Villa", "Villa.pln")
	ecrire(t, pln, "v2 en cours", 0)
	ecrire(t, filepath.Join(d, "Projets", "Villa", "Plan RDC.dwg"), "dwg", vieux)
	evts, _ = s.Parcourir([]string{d}, nil, time.Now())
	a := actions(evts)
	if _, trop := a["Villa.pln"]; trop || a["Plan RDC.dwg"] != "cree" {
		t.Fatalf("attendu : DWG créé, PLN encore en attente ; reçu %v", a)
	}
	if evts[0].Empreinte == "" {
		t.Error("empreinte manquante sur un fichier créé")
	}

	// Une fois stable, la modification est signalee, une seule fois
	evts, _ = s.Parcourir([]string{d}, nil, time.Now().Add(5*time.Minute))
	if a := actions(evts); len(a) != 1 || a["Villa.pln"] != "modifie" {
		t.Fatalf("attendu PLN modifié, reçu %v", a)
	}
	if evts, _ = s.Parcourir([]string{d}, nil, time.Now().Add(6*time.Minute)); len(evts) != 0 {
		t.Fatalf("modification signalée deux fois : %v", actions(evts))
	}

	// Date changee, contenu identique : rien
	quand := time.Now().Add(-3 * time.Minute)
	_ = os.Chtimes(pln, quand, quand)
	if evts, _ = s.Parcourir([]string{d}, nil, time.Now()); len(evts) != 0 {
		t.Fatalf("contenu identique signalé comme modifié : %v", actions(evts))
	}

	// Fichier verrouille : pas d'evenement, une erreur comptee, reessaye ensuite
	ecrire(t, pln, "v3", vieux)
	s.ouvrir = func(string) (io.ReadCloser, error) { return nil, errors.New("verrouillé") }
	evts, erreurs := s.Parcourir([]string{d}, nil, time.Now())
	if len(evts) != 0 || erreurs != 1 {
		t.Fatalf("fichier verrouillé : attendu 0 événement et 1 erreur, reçu %d et %d", len(evts), erreurs)
	}
	s.ouvrir = ouvrirPartage
	if evts, _ = s.Parcourir([]string{d}, nil, time.Now()); actions(evts)["Villa.pln"] != "modifie" {
		t.Fatalf("le fichier déverrouillé n'a pas été repris : %v", actions(evts))
	}

	// Suppression
	_ = os.Remove(filepath.Join(d, "Projets", "Villa", "Plan RDC.dwg"))
	if evts, _ = s.Parcourir([]string{d}, nil, time.Now()); actions(evts)["Plan RDC.dwg"] != "supprime" {
		t.Fatalf("suppression non signalée : %v", actions(evts))
	}

	// Disque debranche : aucun fichier n'est declare supprime
	if evts, _ = s.Parcourir([]string{filepath.Join(d, "absent")}, nil, time.Now()); len(evts) != 0 {
		t.Fatalf("disque absent : des suppressions ont été déclarées : %v", actions(evts))
	}

	// L'agent n'a rien modifie sur le disque
	if b, _ := os.ReadFile(pln); string(b) != "v3" {
		t.Errorf("le fichier source a été modifié : %q", b)
	}
}

func TestSuiviRepriseApresRedemarrage(t *testing.T) {
	d := t.TempDir()
	ecrire(t, filepath.Join(d, "a.dwg"), "1", 10*time.Minute)
	s := NouveauSuivi()
	s.Parcourir([]string{d}, nil, time.Now())
	b, _ := json.Marshal(s)
	s2 := NouveauSuivi()
	if err := json.Unmarshal(b, s2); err != nil {
		t.Fatal(err)
	}
	if evts, _ := s2.Parcourir([]string{d}, nil, time.Now()); len(evts) != 0 {
		t.Fatalf("après redémarrage, l'inventaire est renvoyé : %v", actions(evts))
	}
}

func TestFileHorsLigne(t *testing.T) {
	chemin := filepath.Join(t.TempDir(), "file.json")
	f := OuvrirFile(chemin)
	for i := 0; i < 450; i++ {
		if err := f.Ajouter(Evenement{Type: "activite", Tranche: &Tranche{Logiciel: "Archicad", ActifS: i}}); err != nil {
			t.Fatal(err)
		}
	}

	// Sans connexion : rien ne part, rien n'est perdu
	hs := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(502) }))
	srv := &Serveur{URL: hs.URL, Jeton: "j"}
	if n, err := Vider(srv, f); err == nil || n != 0 {
		t.Fatalf("envoi réussi sans serveur ? n=%d err=%v", n, err)
	}
	hs.Close()
	if n, err := Vider(srv, f); err == nil || n != 0 {
		t.Fatalf("envoi réussi sans réseau ? n=%d err=%v", n, err)
	}

	// L'ordinateur redemarre : la file est relue sur le disque
	f = OuvrirFile(chemin)
	if f.Longueur() != 450 {
		t.Fatalf("file après redémarrage : %d, attendu 450", f.Longueur())
	}

	// Connexion revenue ; le serveur refuse un evenement par lot la premiere fois
	recus := map[string]int{}
	refuse := map[string]bool{}
	hs = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Poste-Jeton") != "j" {
			w.WriteHeader(401)
			return
		}
		var c struct {
			Evenements []Evenement `json:"evenements"`
		}
		_ = json.NewDecoder(r.Body).Decode(&c)
		var ok []string
		for i, e := range c.Evenements {
			if i == 0 && !refuse[e.ID] {
				refuse[e.ID] = true
				continue
			}
			recus[e.ID]++
			ok = append(ok, e.ID)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"recus": ok})
	}))
	defer hs.Close()
	srv.URL = hs.URL
	n, err := Vider(srv, f)
	if err != nil || n != 450 || f.Longueur() != 0 {
		t.Fatalf("après reconnexion : n=%d reste=%d err=%v", n, f.Longueur(), err)
	}
	if len(recus) != 450 {
		t.Fatalf("le serveur a reçu %d événements distincts, attendu 450", len(recus))
	}

	// Poste retire par l'admin
	srv.Jeton = "ancien"
	_ = f.Ajouter(Evenement{Type: "activite", Tranche: &Tranche{}})
	if _, err := Vider(srv, f); !errors.Is(err, ErrRevoque) {
		t.Fatalf("attendu ErrRevoque, reçu %v", err)
	}
}

func TestFilePleine(t *testing.T) {
	f := OuvrirFile(filepath.Join(t.TempDir(), "file.json"))
	lot := make([]Evenement, FileMax+10)
	for i := range lot {
		lot[i] = Evenement{Type: "activite", Tranche: &Tranche{ActifS: i}}
	}
	if err := f.Ajouter(lot...); err != nil {
		t.Fatal(err)
	}
	if f.Longueur() != FileMax || f.Perdus != 10 {
		t.Fatalf("file pleine : longueur %d, perdus %d", f.Longueur(), f.Perdus)
	}
	if p := f.Premiers(1); p[0].Tranche.ActifS != 10 {
		t.Errorf("ce sont les plus anciens qui doivent être abandonnés, premier = %d", p[0].Tranche.ActifS)
	}
}

func TestCodeDuNom(t *testing.T) {
	cas := map[string]string{
		`C:\Users\Zineb\Downloads\S33-Poste-K7M2QX4D.exe`:     "K7M2QX4D",
		`C:\Users\Zineb\Downloads\S33-Poste-k7m2qx4d (1).exe`: "K7M2QX4D",
		`S33-Poste.exe`:     "",
		`S33-Poste-ABC.exe`: "",
		`autre.exe`:         "",
	}
	for nom, attendu := range cas {
		if r := CodeDuNom(nom); r != attendu {
			t.Errorf("CodeDuNom(%q) = %q, attendu %q", nom, r, attendu)
		}
	}
}

func TestInstallationRefuseeSansCode(t *testing.T) {
	if err := installer(filepath.Join(t.TempDir(), "S33-Poste.exe")); err == nil {
		t.Error("installation acceptée sans code")
	}
}
