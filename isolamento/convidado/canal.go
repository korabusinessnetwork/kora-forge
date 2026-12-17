package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
)

// Protocolo do canal (espelho de server/modules/autoforge/ciclo/canal.js).
// Quadro: [4 bytes: tamanho do corpo][corpo JSON][32 bytes: HMAC-SHA256].
// MAC = HMAC(subchave da direção, sessão 0x00 sequência(8 bytes BE) 0x00 corpo).

const (
	limiteCorpo = 64 * 1024
	tamanhoMac  = 32
)

var ErrViolacao = errors.New("violacao do canal")

type Violacao struct{ Motivo string }

func (v Violacao) Error() string { return "violacao do canal: " + v.Motivo }
func (v Violacao) Is(alvo error) bool { return alvo == ErrViolacao }

type Mensagem struct {
	Op    string          `json:"op"`
	Dados json.RawMessage `json:"dados"`
}

type Canal struct {
	chaveEnvio        []byte
	chaveRecebimento  []byte
	sessao            string
	sequenciaEnvio    uint64
	sequenciaRecebida uint64
}

func subchave(chave []byte, direcao string) []byte {
	h := hmac.New(sha256.New, chave)
	h.Write([]byte("kora-forge/canal/v1/" + direcao))
	return h.Sum(nil)
}

func mac(chave []byte, sessao string, sequencia uint64, corpo []byte) []byte {
	h := hmac.New(sha256.New, chave)
	h.Write([]byte(sessao))
	h.Write([]byte{0})
	var s [8]byte
	binary.BigEndian.PutUint64(s[:], sequencia)
	h.Write(s[:])
	h.Write([]byte{0})
	h.Write(corpo)
	return h.Sum(nil)
}

// NovoCanalConvidado cria a ponta do convidado: envia g2h e recebe h2g.
func NovoCanalConvidado(chave []byte, sessao string) (*Canal, error) {
	if len(chave) != 32 || sessao == "" {
		return nil, errors.New("chave ou sessao invalida")
	}
	return &Canal{chaveEnvio: subchave(chave, "g2h"), chaveRecebimento: subchave(chave, "h2g"), sessao: sessao}, nil
}

func (c *Canal) Codificar(op string, dados any) ([]byte, error) {
	bruto, err := json.Marshal(dados)
	if err != nil {
		return nil, err
	}
	corpo, err := json.Marshal(Mensagem{Op: op, Dados: bruto})
	if err != nil {
		return nil, err
	}
	if len(corpo) > limiteCorpo {
		return nil, Violacao{"corpo_grande"}
	}
	c.sequenciaEnvio++
	quadro := make([]byte, 4, 4+len(corpo)+tamanhoMac)
	binary.BigEndian.PutUint32(quadro, uint32(len(corpo)))
	quadro = append(quadro, corpo...)
	return append(quadro, mac(c.chaveEnvio, c.sessao, c.sequenciaEnvio, corpo)...), nil
}

// LerQuadro bloqueia até chegar um quadro completo. Qualquer irregularidade devolve Violacao e o
// chamador deve encerrar: não há resincronização.
func (c *Canal) LerQuadro(leitor io.Reader) (Mensagem, error) {
	var cabecalho [4]byte
	if _, err := io.ReadFull(leitor, cabecalho[:]); err != nil {
		return Mensagem{}, err
	}
	tamanho := binary.BigEndian.Uint32(cabecalho[:])
	if tamanho == 0 || tamanho > limiteCorpo {
		return Mensagem{}, Violacao{"corpo_grande"}
	}
	resto := make([]byte, int(tamanho)+tamanhoMac)
	if _, err := io.ReadFull(leitor, resto); err != nil {
		return Mensagem{}, err
	}
	corpo, recebido := resto[:tamanho], resto[tamanho:]
	esperado := mac(c.chaveRecebimento, c.sessao, c.sequenciaRecebida+1, corpo)
	if !hmac.Equal(esperado, recebido) {
		return Mensagem{}, Violacao{"mac_invalido"}
	}
	c.sequenciaRecebida++
	var mensagem Mensagem
	decodificador := json.NewDecoder(bytes.NewReader(corpo))
	decodificador.DisallowUnknownFields()
	if err := decodificador.Decode(&mensagem); err != nil || mensagem.Op == "" {
		return Mensagem{}, Violacao{"json_invalido"}
	}
	return mensagem, nil
}
