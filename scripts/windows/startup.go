// User-enrolled Fieldbook drive watcher. The local configuration pins a
// particular volume and the complete Windows runtime selected in Settings.
package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

type Config struct {
	Serial uint32
	Digest string
}

var kernel = syscall.NewLazyDLL("kernel32.dll")
var getVolumes = kernel.NewProc("GetLogicalDrives")
var getInfo = kernel.NewProc("GetVolumeInformationW")
var driveType = kernel.NewProc("GetDriveTypeW")

func serial(root string) uint32 {
	path, err := syscall.UTF16PtrFromString(root)
	if err != nil {
		return 0
	}
	p := uintptr(unsafe.Pointer(path))
	kind, _, _ := driveType.Call(p)
	if kind != 2 && kind != 3 {
		return 0
	}
	var id uint32
	ok, _, _ := getInfo.Call(p, 0, 0, uintptr(unsafe.Pointer(&id)), 0, 0, 0, 0)
	if ok == 0 {
		return 0
	}
	return id
}
func digest(root string) (string, error) {
	h := sha256.New()
	err := filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		if !d.Type().IsRegular() {
			return fmt.Errorf("unexpected runtime entry")
		}
		if strings.HasPrefix(d.Name(), "._") || d.Name() == ".DS_Store" {
			return nil
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		file, err := os.Open(path)
		if err != nil {
			return err
		}
		defer file.Close()
		sum := sha256.New()
		if _, err = io.Copy(sum, file); err != nil {
			return err
		}
		fmt.Fprintf(h, "%s\x00%x\n", rel, sum.Sum(nil))
		return nil
	})
	return fmt.Sprintf("%x", h.Sum(nil)), err
}
func main() {
	if len(os.Args) == 3 && os.Args[1] == "identify" {
		root := os.Args[2]
		sum, err := digest(filepath.Join(root, "Runtime", "win-x64"))
		if err != nil {
			os.Exit(1)
		}
		json.NewEncoder(os.Stdout).Encode(Config{serial(root), sum})
		return
	}
	exe, err := os.Executable()
	if err != nil {
		return
	}
	settings := filepath.Join(filepath.Dir(exe), "drive.json")
	original, err := os.ReadFile(settings)
	var config Config
	if err != nil || json.Unmarshal(original, &config) != nil || config.Serial == 0 || len(config.Digest) != 64 {
		return
	}
	var seen uintptr
	if len(os.Args) == 2 && os.Args[1] == "attached" {
		seen, _, _ = getVolumes.Call()
	}
	for {
		contents, err := os.ReadFile(settings)
		if err != nil || string(contents) != string(original) {
			return
		}
		drives, _, _ := getVolumes.Call()
		seen &= drives
		for i := 0; i < 26; i++ {
			bit := uintptr(1) << i
			if drives&bit == 0 || seen&bit != 0 {
				continue
			}
			root := fmt.Sprintf("%c:\\", 'A'+i)
			if serial(root) != config.Serial {
				continue
			}
			runtime := filepath.Join(root, "Runtime", "win-x64")
			if _, err := os.Stat(filepath.Join(runtime, "Fieldbook.exe")); err != nil {
				continue
			}
			seen |= bit
			sum, err := digest(runtime)
			if err != nil || sum != config.Digest || serial(root) != config.Serial {
				continue
			}
			if data, err := os.ReadFile(settings); err != nil || string(data) != string(original) {
				return
			}
			cmd := exec.Command(filepath.Join(runtime, "Fieldbook.exe"))
			cmd.Dir = runtime
			if cmd.Start() == nil {
				cmd.Process.Release()
			}
		}
		time.Sleep(3 * time.Second)
	}
}
