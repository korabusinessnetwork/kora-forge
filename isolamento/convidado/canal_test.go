package main

import (
	"bytes"
	"encoding/hex"
	"errors"
	"testing"
)

// Vetores gerados por canal.js com a chave 00..1f e a sessão "ciclo-1". Se o formato mudar de um
// lado, estes testes quebram nos dois.
const (
	pingHostParaConvidado = "000000257b226f70223a2270696e67222c226461646f73223a7b226e6f6e6365223a22616263227d7d9cada5598b1677a189444aee06fa361c2b7bc13deeb16eb902b9e55669150539"
	pongConvidadoParaHost = "000000257b226f70223a22706f6e67222c226461646f73223a7b226e6f6e6365223a22616263227d7d90641fd037717ba44fcc0148721dfa11d2313f86bc00d82537769c0fff3ec5c1"
)

func chaveDeTeste() []byte {
	chave := make([]byte, 32)
	for i := range chave {
		chave[i] = byte(i)
	}
	return chave
}

func novoCanal(t *testing.T) *Canal {
	canal, err := NovoCanalConvidado(chaveDeTeste(), "ciclo-1")
	if err != nil {
		t.Fatal(err)
	}
	return canal
}

func TestLeQuadroDoHost(t *testing.T) {
	quadro, _ := hex.DecodeString(pingHostParaConvidado)
	mensagem, err := novoCanal(t).LerQuadro(bytes.NewReader(quadro))
	if err != nil || mensagem.Op != "ping" || string(mensagem.Dados) != `{"nonce":"abc"}` {
		t.Fatalf("mensagem inesperada: %+v %v", mensagem, err)
	}
}

func TestCodificaIgualAoHost(t *testing.T) {
	quadro, err := novoCanal(t).Codificar("pong", map[string]string{"nonce": "abc"})
	if err != nil || hex.EncodeToString(quadro) != pongConvidadoParaHost {
		t.Fatalf("quadro diferente do vetor: %x %v", quadro, err)
	}
}

func violacao(err error, motivo string) bool {
	var v Violacao
	return errors.As(err, &v) && v.Motivo == motivo
}

func TestRecusaAdulteracaoReflexaoERepeticao(t *testing.T) {
	quadro, _ := hex.DecodeString(pingHostParaConvidado)
	adulterado := append([]byte{}, quadro...)
	adulterado[6] ^= 1
	if _, err := novoCanal(t).LerQuadro(bytes.NewReader(adulterado)); !violacao(err, "mac_invalido") {
		t.Fatalf("esperava mac_invalido: %v", err)
	}
	refletido, _ := hex.DecodeString(pongConvidadoParaHost)
	if _, err := novoCanal(t).LerQuadro(bytes.NewReader(refletido)); !violacao(err, "mac_invalido") {
		t.Fatalf("quadro da outra direcao deve ser recusado: %v", err)
	}
	canal := novoCanal(t)
	if _, err := canal.LerQuadro(bytes.NewReader(quadro)); err != nil {
		t.Fatal(err)
	}
	if _, err := canal.LerQuadro(bytes.NewReader(quadro)); !violacao(err, "mac_invalido") {
		t.Fatalf("repeticao deve ser recusada: %v", err)
	}
}

func TestRecusaTamanhoAbusivoPeloPrefixo(t *testing.T) {
	for _, prefixo := range [][]byte{{0, 0, 0, 0}, {0, 1, 0, 1}} {
		if _, err := novoCanal(t).LerQuadro(bytes.NewReader(prefixo)); !violacao(err, "corpo_grande") {
			t.Fatalf("prefixo %v deve ser recusado: %v", prefixo, err)
		}
	}
}
