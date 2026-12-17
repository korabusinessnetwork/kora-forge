"""Gera a imagem do ciclo: ISO Alpine oficial + overlay com o agente, a chave e a sessão.

A chave só existe nesta imagem e no arquivo de plano do ciclo; a imagem é descartável e deve ser
removida assim que a VM subir. Uso: python montar-imagem.py <plano.json>
"""
import hashlib
import io
import json
import sys
import tarfile
from pathlib import Path

import pycdlib

plano = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
original = Path(plano["isoBase"])
agente = Path(plano["agente"])
pasta = Path(plano["pasta"])
overlay = pasta / "forge.apkovl.tar.gz"
saida = Path(plano["isoSaida"])

if plano["isoBaseSha256"] != hashlib.sha256(original.read_bytes()).hexdigest():
    raise RuntimeError("A imagem base nao corresponde ao hash esperado.")
if overlay.exists() or saida.exists():
    raise RuntimeError("Os arquivos do ciclo ja existem; nada sera sobrescrito.")
if len(bytes.fromhex(plano["chaveHex"])) != 32:
    raise RuntimeError("A chave do canal precisa ter 32 bytes.")


def adicionar(arquivo, nome, dados, modo):
    entrada = tarfile.TarInfo(nome)
    entrada.size = len(dados)
    entrada.mode = modo
    entrada.uid = entrada.gid = 0
    entrada.uname = entrada.gname = "root"
    arquivo.addfile(entrada, io.BytesIO(dados))


with tarfile.open(overlay, "x:gz") as arquivo:
    adicionar(arquivo, "etc/.default_boot_services", b"", 0o644)
    adicionar(
        arquivo,
        "etc/local.d/forge.start",
        b"#!/bin/sh\n/usr/local/bin/forge-canal /dev/ttyS1 > /dev/ttyS0 2>&1 &\n",
        0o755,
    )
    adicionar(arquivo, "usr/local/bin/forge-canal", agente.read_bytes(), 0o755)
    adicionar(arquivo, "etc/forge/canal.key", (plano["chaveHex"] + "\n").encode(), 0o400)
    adicionar(arquivo, "etc/forge/sessao", (plano["sessao"] + "\n").encode(), 0o400)
    elo = tarfile.TarInfo("etc/runlevels/default/local")
    elo.type = tarfile.SYMTYPE
    elo.linkname = "/etc/init.d/local"
    arquivo.addfile(elo)

iso = pycdlib.PyCdlib()
iso.open(str(original))
try:
    if not iso.has_rock_ridge():
        raise RuntimeError("A imagem original nao possui Rock Ridge.")
    iso.add_file(str(overlay), iso_path="/FORGE.TGZ;1", rr_name="forge.apkovl.tar.gz")
    iso.write(str(saida))
finally:
    iso.close()

iso = pycdlib.PyCdlib()
iso.open(str(saida))
try:
    conteudo = io.BytesIO()
    iso.get_file_from_iso_fp(conteudo, rr_path="/forge.apkovl.tar.gz")
    if conteudo.getvalue() != overlay.read_bytes():
        raise RuntimeError("O overlay gravado na imagem nao corresponde ao original.")
finally:
    iso.close()
overlay.unlink()
print("Imagem do ciclo preparada; overlay conferido e removido.")
