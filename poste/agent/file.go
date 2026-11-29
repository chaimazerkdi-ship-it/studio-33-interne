package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
)

// Evenement en attente d'envoi. Garde sur le disque : sans connexion, rien
// n'est perdu, tout part au retour d'Internet.
type Evenement struct {
	ID      string            `json:"id"`
	Type    string            `json:"type"` // activite, fichier
	Tranche *Tranche          `json:"activite,omitempty"`
	Fichier *EvenementFichier `json:"fichier,omitempty"`
}

const FileMax = 60000 // environ trois semaines sans connexion

type File struct {
	mu     sync.Mutex
	chemin string
	evts   []Evenement
	Perdus int // evenements abandonnes parce que la file etait pleine
}

func OuvrirFile(chemin string) *File {
	f := &File{chemin: chemin}
	if b, err := os.ReadFile(chemin); err == nil {
		_ = json.Unmarshal(b, &f.evts)
	}
	return f
}

func nouvelID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (f *File) Ajouter(evts ...Evenement) error {
	if len(evts) == 0 {
		return nil
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, e := range evts {
		if e.ID == "" {
			e.ID = nouvelID()
		}
		f.evts = append(f.evts, e)
	}
	if n := len(f.evts) - FileMax; n > 0 {
		f.evts = append([]Evenement(nil), f.evts[n:]...)
		f.Perdus += n
	}
	return f.ecrire()
}

func (f *File) Longueur() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.evts)
}

// Premiers rend les n plus anciens, sans les retirer.
func (f *File) Premiers(n int) []Evenement {
	f.mu.Lock()
	defer f.mu.Unlock()
	if n > len(f.evts) {
		n = len(f.evts)
	}
	return append([]Evenement(nil), f.evts[:n]...)
}

// Retirer enleve les evenements que le serveur a confirme avoir recus.
func (f *File) Retirer(ids []string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	recus := map[string]bool{}
	for _, id := range ids {
		recus[id] = true
	}
	reste := f.evts[:0:0]
	for _, e := range f.evts {
		if !recus[e.ID] {
			reste = append(reste, e)
		}
	}
	f.evts = reste
	return f.ecrire()
}

func (f *File) ecrire() error {
	b, err := json.Marshal(f.evts)
	if err != nil {
		return err
	}
	return ecrireAtomique(f.chemin, b)
}

// ecrireAtomique : ecrit a cote puis renomme, pour ne jamais laisser un
// fichier a moitie ecrit apres une coupure de courant.
func ecrireAtomique(chemin string, b []byte) error {
	if err := os.MkdirAll(filepath.Dir(chemin), 0o700); err != nil {
		return err
	}
	tmp := chemin + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, chemin)
}
