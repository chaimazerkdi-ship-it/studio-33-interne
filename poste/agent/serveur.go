package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
)

const (
	Version       = "1.0.0"
	URLParDefaut  = "https://yjxcqptgugatrxeyzrdc.supabase.co/functions/v1/agent-poste"
	TailleEnvoi   = 200
	delaiRequetes = 40 * time.Second
)

// ErrRevoque : le serveur ne reconnait plus ce poste (retire par l'admin).
var ErrRevoque = errors.New("poste retiré par le cabinet")

type Reglages struct {
	Dossiers   []string          `json:"dossiers,omitempty"`
	Extensions []string          `json:"extensions,omitempty"`
	Logiciels  map[string]string `json:"logiciels,omitempty"`
	Pause      bool              `json:"pause,omitempty"`
}

type Serveur struct {
	URL   string
	Jeton string
	HTTP  *http.Client
}

func (s *Serveur) appeler(corps map[string]any, reponse any) error {
	b, _ := json.Marshal(corps)
	req, err := http.NewRequest("POST", s.URL, bytes.NewReader(b))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if s.Jeton != "" {
		req.Header.Set("X-Poste-Jeton", s.Jeton)
	}
	c := s.HTTP
	if c == nil {
		c = &http.Client{Timeout: delaiRequetes}
	}
	r, err := c.Do(req)
	if err != nil {
		return err
	}
	defer r.Body.Close()
	texte, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if r.StatusCode == 401 || r.StatusCode == 403 {
		return ErrRevoque
	}
	if r.StatusCode != 200 {
		var e struct {
			Error string `json:"error"`
		}
		_ = json.Unmarshal(texte, &e)
		if e.Error == "" {
			e.Error = fmt.Sprintf("réponse %d du serveur", r.StatusCode)
		}
		return errors.New(e.Error)
	}
	if reponse != nil {
		return json.Unmarshal(texte, reponse)
	}
	return nil
}

// Verifier : a qui ce code d'installation rattache-t-il le poste ? Rien n'est installe.
func (s *Serveur) Verifier(code string) (nom string, err error) {
	var r struct {
		Nom string `json:"nom"`
	}
	err = s.appeler(map[string]any{"action": "verifier", "code": code}, &r)
	return r.Nom, err
}

// Enroler echange le code d'installation (usage unique) contre le jeton du poste.
func (s *Serveur) Enroler(code, machine string) (jeton string, err error) {
	var r struct {
		Jeton string `json:"jeton"`
	}
	err = s.appeler(map[string]any{"action": "enroler", "code": code, "machine": machine, "version": Version}, &r)
	if err == nil && len(r.Jeton) < 32 {
		err = errors.New("réponse du serveur incomplète")
	}
	return r.Jeton, err
}

// Envoyer transmet un lot ; rend les identifiants que le serveur a bien enregistres.
func (s *Serveur) Envoyer(evts []Evenement) ([]string, error) {
	var r struct {
		Recus []string `json:"recus"`
	}
	err := s.appeler(map[string]any{"action": "evenements", "evenements": evts}, &r)
	return r.Recus, err
}

type Etat struct {
	EnAttente     int    `json:"en_attente"`
	Perdus        int    `json:"perdus"`
	ErreursLect   int    `json:"erreurs_lecture"`
	DerniereErr   string `json:"derniere_erreur,omitempty"`
	FichiersSuivi int    `json:"fichiers_suivis"`
}

// Battement : « je suis la », avec l'etat du poste ; le serveur repond avec les reglages.
func (s *Serveur) Battement(e Etat) (Reglages, error) {
	var r struct {
		Reglages Reglages `json:"reglages"`
	}
	err := s.appeler(map[string]any{"action": "battement", "version": Version, "etat": e}, &r)
	return r.Reglages, err
}

// Vider envoie la file par lots jusqu'a ce qu'elle soit vide ou qu'un envoi echoue.
func Vider(s *Serveur, f *File) (envoyes int, err error) {
	for {
		lot := f.Premiers(TailleEnvoi)
		if len(lot) == 0 {
			return envoyes, nil
		}
		recus, err := s.Envoyer(lot)
		if err != nil {
			return envoyes, err
		}
		if len(recus) == 0 {
			return envoyes, errors.New("le serveur n'a rien enregistré")
		}
		if err := f.Retirer(recus); err != nil {
			return envoyes, err
		}
		envoyes += len(recus)
	}
}
