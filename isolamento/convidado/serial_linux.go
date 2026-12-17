//go:build linux

package main

import (
	"os"
	"syscall"
	"unsafe"
)

// abrirSerial abre a porta serial em modo bruto: sem eco, sem tradução de linha, 8 bits.
func abrirSerial(caminho string) (*os.File, error) {
	f, err := os.OpenFile(caminho, os.O_RDWR, 0)
	if err != nil {
		return nil, err
	}
	var term syscall.Termios
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), syscall.TCGETS, uintptr(unsafe.Pointer(&term))); e != 0 {
		f.Close()
		return nil, e
	}
	term.Iflag = 0
	term.Oflag = 0
	term.Lflag = 0
	term.Cflag = syscall.CS8 | syscall.CREAD | syscall.CLOCAL | syscall.B115200
	term.Cc[syscall.VMIN] = 1
	term.Cc[syscall.VTIME] = 0
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), syscall.TCSETS, uintptr(unsafe.Pointer(&term))); e != 0 {
		f.Close()
		return nil, e
	}
	return f, nil
}
