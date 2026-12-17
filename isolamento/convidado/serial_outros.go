//go:build !linux

package main

import (
	"errors"
	"os"
)

func abrirSerial(string) (*os.File, error) {
	return nil, errors.New("o agente do convidado só roda em Linux")
}
