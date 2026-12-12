"""Prepare a disposable CI-only copy with synthetic replacements for legacy QA fixtures."""
from pathlib import Path
import shutil
import sys

source, target = map(Path, sys.argv[1:3])
for name in ("drizzle/migrations", "docs/comercial-v5/sql", "supabase/migrations", "supabase/functions", "scripts/qa-503-pg-test"):
    shutil.copytree(source / name, target / name, dirs_exist_ok=True)
substitutions = {
    "3f2629f3-02ff-409a-9580-865785a4929c": "aaaaaaaa-1111-4111-8111-111111111111",
    "bbacb9f5-c6b4-4e31-92d9-5379861204de": "bbbbbbbb-2222-4222-8222-222222222222",
    "01a2691e-9b15-7bff-8ca6-ba549e97afe1": "cccccccc-3333-4333-8333-333333333333",
    "76347399": "99000001",
    "+51964611716": "+51900000001",
    "964611716": "900000001",
    "72696484": "00000001",
    "Kevin Ramos Bonifacio": "CLIENTE SINTETICO",
    "QA V5 KEVIN": "QA SINTETICO",
}
for file in target.rglob('*'):
    if file.is_file() and file.suffix in ('.sql', '.ts', '.sh'):
        text = file.read_text(encoding='utf-8')
        for old, new in substitutions.items():
            text = text.replace(old, new)
        file.write_text(text, encoding='utf-8')

