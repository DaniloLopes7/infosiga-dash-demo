"""Roda o pipeline BACK inteiro, na ordem: 01 → 02 → 03 → 04 → 05.

Uso (na raiz do repositório):
    python src/pipeline.py            # tudo
    python src/pipeline.py --sem-modelo   # pula o 04 (mais rápido; modelo.json existente é mantido)
"""
from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

SRC = Path(__file__).resolve().parent
ETAPAS = ["01_perfil_dados.py", "02_integracao.py", "03_indicadores.py", "04_modelo.py", "05_exportar_web.py"]


def main() -> int:
    pular = {"04_modelo.py"} if "--sem-modelo" in sys.argv else set()
    for etapa in ETAPAS:
        if etapa in pular:
            print(f"== {etapa} (pulado)")
            continue
        print(f"== {etapa}", flush=True)
        t0 = time.time()
        r = subprocess.run([sys.executable, "-u", str(SRC / etapa)], cwd=SRC.parent)
        if r.returncode:
            print(f"FALHOU: {etapa} (código {r.returncode})")
            return r.returncode
        print(f"   {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
