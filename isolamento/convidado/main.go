package main

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"sync"
	"time"
)

// Agente do convidado. Esta versão só prova o canal autenticado: responde a `ping` com `pong` e
// encerra com `encerrar`. A chave e a sessão vêm de arquivos gravados na imagem do ciclo; o agente
// nunca as imprime.
const (
	arquivoChave  = "/etc/forge/canal.key"
	arquivoSessao = "/etc/forge/sessao"
	portaPadrao   = "/dev/ttyS1"
)

type primeiroByte struct {
	origem io.Reader
	uma    sync.Once
	aviso  func()
}

func (p *primeiroByte) Read(buffer []byte) (int, error) {
	n, err := p.origem.Read(buffer)
	if n > 0 {
		p.uma.Do(p.aviso)
	}
	return n, err
}

func lerConfiguracao() ([]byte, string, error) {
	bruto, err := os.ReadFile(arquivoChave)
	if err != nil {
		return nil, "", err
	}
	chave, err := hex.DecodeString(strings.TrimSpace(string(bruto)))
	if err != nil {
		return nil, "", errors.New("chave do canal invalida")
	}
	sessao, err := os.ReadFile(arquivoSessao)
	if err != nil {
		return nil, "", err
	}
	return chave, strings.TrimSpace(string(sessao)), nil
}

func decodificarEstrito(dados json.RawMessage, destino any) bool {
	d := json.NewDecoder(bytes.NewReader(dados))
	d.DisallowUnknownFields()
	return d.Decode(destino) == nil
}

func executar(porta string) error {
	chave, sessao, err := lerConfiguracao()
	if err != nil {
		return err
	}
	canal, err := NovoCanalConvidado(chave, sessao)
	if err != nil {
		return err
	}
	f, err := abrirSerial(porta)
	if err != nil {
		return err
	}
	defer f.Close()

	parar := make(chan struct{})
	parado := make(chan struct{})
	go func() {
		defer close(parado)
		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()
		for {
			// A serial não tem estado de conexão: sem este sinal o host não sabe quando falar.
			if _, err := f.WriteString("FORGE-READY\n"); err != nil {
				return
			}
			select {
			case <-parar:
				return
			case <-ticker.C:
			}
		}
	}()
	leitor := &primeiroByte{origem: f, aviso: func() { close(parar) }}

	for {
		mensagem, err := canal.LerQuadro(leitor)
		if err != nil {
			leitor.uma.Do(leitor.aviso)
		}
		<-parado
		if err != nil {
			var v Violacao
			if errors.As(err, &v) {
				fmt.Fprintf(f, "FORGE-VIOLACAO %s\n", v.Motivo)
			}
			return err
		}
		switch mensagem.Op {
		case "ping":
			var pedido struct {
				Nonce string `json:"nonce"`
			}
			if !decodificarEstrito(mensagem.Dados, &pedido) || len(pedido.Nonce) == 0 || len(pedido.Nonce) > 64 {
				fmt.Fprintln(f, "FORGE-VIOLACAO dados_invalidos")
				return Violacao{"dados_invalidos"}
			}
			quadro, err := canal.Codificar("pong", pedido)
			if err != nil {
				return err
			}
			if _, err := f.Write(quadro); err != nil {
				return err
			}
		case "encerrar":
			return nil
		default:
			fmt.Fprintln(f, "FORGE-VIOLACAO operacao_desconhecida")
			return Violacao{"operacao_desconhecida"}
		}
	}
}

func main() {
	fmt.Fprintln(os.Stderr, "FORGE-AGENTE iniciado")
	porta := portaPadrao
	if len(os.Args) > 1 {
		porta = os.Args[1]
	}
	if err := executar(porta); err != nil {
		fmt.Fprintln(os.Stderr, "FORGE-ERRO", err)
		os.Exit(1)
	}
}
