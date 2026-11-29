package main

import (
	"sort"
	"time"
)

// Une mesure, prise toutes les quelques secondes : quel logiciel est au
// premier plan, et depuis combien de temps personne n'a touche le clavier
// ou la souris. Aucune touche, aucune image de l'ecran.
type Mesure struct {
	Quand    time.Time
	Logiciel string // "" = autre programme
	Fichier  string
	Inactif  time.Duration // temps ecoule depuis la derniere action
}

// Une tranche d'activite envoyee au serveur.
type Tranche struct {
	Debut    time.Time `json:"debut"`
	Logiciel string    `json:"logiciel"`
	Fichier  string    `json:"fichier"`
	ActifS   int       `json:"actif_s"`
	InactifS int       `json:"inactif_s"`
}

const (
	DureeTranche = 5 * time.Minute
	// Au-dela, la personne est consideree absente du poste
	SeuilInactif = 3 * time.Minute
	// Une mesure ne vaut jamais plus que ceci (veille, ordinateur ferme)
	EcartMax = 30 * time.Second
)

type cleTranche struct {
	debut    int64
	logiciel string
	fichier  string
}

// Agregateur additionne les mesures par tranche de 5 minutes.
type Agregateur struct {
	derniere time.Time
	cours    map[cleTranche]*Tranche
}

func NouvelAgregateur() *Agregateur {
	return &Agregateur{cours: map[cleTranche]*Tranche{}}
}

// Ajouter prend une mesure. Le temps credite est celui ecoule depuis la
// mesure precedente, plafonne : apres une veille, on ne credite rien.
func (a *Agregateur) Ajouter(m Mesure) {
	ecart := time.Duration(0)
	if !a.derniere.IsZero() {
		ecart = m.Quand.Sub(a.derniere)
	}
	a.derniere = m.Quand
	if ecart <= 0 || ecart > EcartMax {
		return
	}
	logiciel, fichier := m.Logiciel, m.Fichier
	if logiciel == "" {
		logiciel, fichier = "autre", ""
	}
	debut := m.Quand.Truncate(DureeTranche)
	c := cleTranche{debut.Unix(), logiciel, fichier}
	t := a.cours[c]
	if t == nil {
		t = &Tranche{Debut: debut.UTC(), Logiciel: logiciel, Fichier: fichier}
		a.cours[c] = t
	}
	s := int(ecart.Round(time.Second) / time.Second)
	if m.Inactif >= SeuilInactif {
		t.InactifS += s
	} else {
		t.ActifS += s
	}
}

// Terminees rend, et retire, les tranches dont les 5 minutes sont ecoulees.
// Avec tout=true, rend aussi la tranche en cours (arret de l'agent).
func (a *Agregateur) Terminees(maintenant time.Time, tout bool) []Tranche {
	limite := maintenant.Truncate(DureeTranche).Unix()
	var res []Tranche
	for c, t := range a.cours {
		if tout || c.debut < limite {
			// Une tranche « autre » entierement inactive n'apprend rien
			if !(t.Logiciel == "autre" && t.ActifS == 0) {
				res = append(res, *t)
			}
			delete(a.cours, c)
		}
	}
	sort.Slice(res, func(i, j int) bool {
		if !res[i].Debut.Equal(res[j].Debut) {
			return res[i].Debut.Before(res[j].Debut)
		}
		if res[i].Logiciel != res[j].Logiciel {
			return res[i].Logiciel < res[j].Logiciel
		}
		return res[i].Fichier < res[j].Fichier
	})
	return res
}
