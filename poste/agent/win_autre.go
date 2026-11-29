//go:build !windows

package main

import (
	"errors"
	"io"
	"os"
	"time"
)

// Hors Windows, l'agent ne mesure rien : ce fichier ne sert qu'aux tests.

func ouvrirPartage(chemin string) (io.ReadCloser, error) { return os.Open(chemin) }
func premierPlan() (exe, titre string)                   { return "", "" }
func inactifDepuis() time.Duration                       { return 0 }
func message(titre, texte string, question bool) bool    { return false }
func instanceUnique() bool                               { return true }
func demarrageAuto(exe string, actif bool) error         { return errors.New("Windows seulement") }
func lancerDetache(exe string, args ...string) error     { return errors.New("Windows seulement") }
func disquesFixes() []string                             { return nil }
