package main

import (
	"path/filepath"
	"regexp"
	"strings"
)

// Logiciels professionnels reconnus. Pour eux seulement, l'agent note le nom
// du fichier ouvert (lu dans le titre de la fenetre). Tout autre programme
// est compte sous « autre », sans nom ni titre : l'agent ne sait pas et ne
// dit pas ce que c'est.
var logicielsParDefaut = map[string]string{
	"archicad.exe":      "Archicad",
	"acad.exe":          "AutoCAD",
	"acadlt.exe":        "AutoCAD",
	"sketchup.exe":      "SketchUp",
	"layout.exe":        "SketchUp LayOut",
	"lumion.exe":        "Lumion",
	"lumion pro.exe":    "Lumion",
	"enscape.exe":       "Enscape",
	"enscapeclient.exe": "Enscape",
	"twinmotion.exe":    "Twinmotion",
	"photoshop.exe":     "Photoshop",
	"indesign.exe":      "InDesign",
	"illustrator.exe":   "Illustrator",
}

// Logiciel renvoie le nom du logiciel professionnel pour un executable
// (chemin complet ou nom seul), ou "" s'il n'est pas dans la liste.
func Logiciel(exe string, liste map[string]string) string {
	if liste == nil {
		liste = logicielsParDefaut
	}
	nom := strings.ToLower(strings.TrimSpace(exe))
	if i := strings.LastIndexAny(nom, `\/`); i >= 0 {
		nom = nom[i+1:]
	}
	return liste[nom]
}

var (
	reCrochets  = regexp.MustCompile(`\[([^\]]+)\]`)
	reExtension = regexp.MustCompile(`(?i)[^\\/:*?"<>|\[\]]+\.(pln|pla|tpl|dwg|dxf|dwt|skp|layout|ls\d*|psd|indd|ai|ifc|rvt)\b`)
	// Morceaux de titre qui nomment le logiciel et non le fichier
	reMarque = regexp.MustCompile(`(?i)^(graphisoft\s+)?(archicad|autodesk|autocad|sketchup|layout|lumion|enscape|twinmotion|adobe|photoshop|indesign|illustrator)\b.*$`)
)

// FichierDuTitre tire le nom du fichier ouvert du titre de la fenetre d'un
// logiciel professionnel : « Villa Tamraght.pln - Archicad 26 »,
// « Autodesk AutoCAD 2022 - [Plan RDC.dwg] », « Maison.skp - SketchUp Pro ».
// Renvoie "" quand le titre ne nomme aucun fichier (« Sans titre »).
func FichierDuTitre(titre string) string {
	t := strings.TrimSpace(titre)
	if t == "" {
		return ""
	}
	// 1. Un nom avec une extension connue, ou qu'il soit dans le titre
	if m := reExtension.FindString(t); m != "" {
		return nettoyerNom(m)
	}
	// 2. Entre crochets (AutoCAD)
	if m := reCrochets.FindStringSubmatch(t); m != nil {
		return nettoyerNom(m[1])
	}
	// 3. « Nom - Logiciel » ou « Logiciel - Nom » : on garde le morceau qui
	//    ne nomme pas le logiciel
	morceaux := strings.Split(t, " - ")
	if len(morceaux) < 2 {
		return ""
	}
	for _, m := range morceaux {
		m = strings.TrimSpace(m)
		if m == "" || reMarque.MatchString(m) {
			continue
		}
		return nettoyerNom(m)
	}
	return ""
}

func nettoyerNom(n string) string {
	n = strings.TrimSpace(n)
	n = strings.TrimSuffix(n, "*") // modifications non enregistrees
	n = strings.TrimSpace(n)
	n = filepath.Base(strings.ReplaceAll(n, `\`, "/"))
	bas := strings.ToLower(n)
	for _, vide := range []string{"sans titre", "untitled", "dessin1.dwg", "drawing1.dwg", ".", "/"} {
		if bas == vide {
			return ""
		}
	}
	if len(n) > 180 {
		n = n[:180]
	}
	return n
}
