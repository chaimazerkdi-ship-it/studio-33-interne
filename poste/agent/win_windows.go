//go:build windows

package main

import (
	"io"
	"os"
	"os/exec"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")

	pGetForegroundWindow        = user32.NewProc("GetForegroundWindow")
	pGetWindowTextW             = user32.NewProc("GetWindowTextW")
	pGetWindowThreadProcessId   = user32.NewProc("GetWindowThreadProcessId")
	pGetLastInputInfo           = user32.NewProc("GetLastInputInfo")
	pMessageBoxW                = user32.NewProc("MessageBoxW")
	pGetTickCount               = kernel32.NewProc("GetTickCount")
	pQueryFullProcessImageNameW = kernel32.NewProc("QueryFullProcessImageNameW")
	pCreateMutexW               = kernel32.NewProc("CreateMutexW")
	pGetDriveTypeW              = kernel32.NewProc("GetDriveTypeW")
)

// ouvrirPartage ouvre un fichier en lecture seule en laissant aux autres
// programmes tous les droits (lire, ecrire, renommer, supprimer) : Archicad
// ou AutoCAD peuvent enregistrer pendant que l'agent lit, sans erreur
// « fichier verrouille ».
func ouvrirPartage(chemin string) (io.ReadCloser, error) {
	p, err := syscall.UTF16PtrFromString(chemin)
	if err != nil {
		return nil, err
	}
	h, err := syscall.CreateFile(p, syscall.GENERIC_READ,
		syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE,
		nil, syscall.OPEN_EXISTING, syscall.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return nil, err
	}
	return os.NewFile(uintptr(h), chemin), nil
}

// premierPlan : le programme de la fenetre active et le titre de cette
// fenetre. Rien d'autre n'est lu : ni le contenu, ni les touches, ni l'ecran.
func premierPlan() (exe, titre string) {
	h, _, _ := pGetForegroundWindow.Call()
	if h == 0 {
		return "", ""
	}
	var pid uint32
	pGetWindowThreadProcessId.Call(h, uintptr(unsafe.Pointer(&pid)))
	if pid == 0 {
		return "", ""
	}
	const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
	ph, err := syscall.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return "", ""
	}
	defer syscall.CloseHandle(ph)
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if r, _, _ := pQueryFullProcessImageNameW.Call(uintptr(ph), 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&n))); r == 0 {
		return "", ""
	}
	exe = syscall.UTF16ToString(buf[:n])
	// Le titre n'est lu que pour un logiciel professionnel de la liste
	if Logiciel(exe, logicielsActifs()) == "" {
		return exe, ""
	}
	t := make([]uint16, 512)
	m, _, _ := pGetWindowTextW.Call(h, uintptr(unsafe.Pointer(&t[0])), uintptr(len(t)))
	return exe, syscall.UTF16ToString(t[:m])
}

// inactifDepuis : temps ecoule depuis la derniere action au clavier ou a la
// souris. Windows donne seulement l'heure de cette action, jamais son contenu.
func inactifDepuis() time.Duration {
	var info struct {
		Taille uint32
		Heure  uint32
	}
	info.Taille = uint32(unsafe.Sizeof(info))
	if r, _, _ := pGetLastInputInfo.Call(uintptr(unsafe.Pointer(&info))); r == 0 {
		return 0
	}
	t, _, _ := pGetTickCount.Call()
	return time.Duration(uint32(t)-info.Heure) * time.Millisecond
}

func message(titre, texte string, question bool) bool {
	t, _ := syscall.UTF16PtrFromString(titre)
	x, _ := syscall.UTF16PtrFromString(texte)
	style := uintptr(0x40) // information
	if question {
		style |= 0x1 // OK / Annuler
	}
	r, _, _ := pMessageBoxW.Call(0, uintptr(unsafe.Pointer(x)), uintptr(unsafe.Pointer(t)), style)
	return r == 1
}

// instanceUnique : faux si l'agent tourne deja dans cette session.
func instanceUnique() bool {
	nom, _ := syscall.UTF16PtrFromString("Local\\Studio33Poste")
	_, _, err := pCreateMutexW.Call(0, 0, uintptr(unsafe.Pointer(nom)))
	return err != syscall.ERROR_ALREADY_EXISTS
}

const cleRun = `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`

// demarrageAuto inscrit (ou retire) l'agent au demarrage de la session de la
// personne. Aucun droit d'administrateur n'est necessaire.
func demarrageAuto(exe string, actif bool) error {
	var c *exec.Cmd
	if actif {
		c = exec.Command("reg", "add", cleRun, "/v", "Studio33Poste", "/t", "REG_SZ", "/d", `"`+exe+`" tourner`, "/f")
	} else {
		c = exec.Command("reg", "delete", cleRun, "/v", "Studio33Poste", "/f")
	}
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c.Run()
}

func lancerDetache(exe string, args ...string) error {
	c := exec.Command(exe, args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c.Start()
}

// disquesFixes : les disques durs internes autres que C: (D:\, E:\...).
func disquesFixes() []string {
	var res []string
	for l := 'D'; l <= 'Z'; l++ {
		racine := string(l) + `:\`
		p, _ := syscall.UTF16PtrFromString(racine)
		if t, _, _ := pGetDriveTypeW.Call(uintptr(unsafe.Pointer(p))); t == 3 { // DRIVE_FIXED
			res = append(res, racine)
		}
	}
	return res
}
