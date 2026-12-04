"""Capture the current frontend source identity without modifying source files."""
from pathlib import Path
import hashlib
import json
import subprocess

BASELINE_SHA256 = 'F60ACFFC2950E509B5E19F8DB3A4B1B97E4E2FC5BD6B1C554E57E45E01D1C920'
ALLOWED_DELETED = frozenset({
    'src/components/auth/AuthControl.tsx',
    'src/components/auth/GoogleIcon.tsx',
    'src/components/auth/SignInButton.tsx',
    'src/components/auth/UserMenu.tsx',
    'src/services/auth/browserAuthPolicy.ts',
    'src/services/auth/firebaseAuth.ts',
    'src/services/auth/terminalAccount.ts',
    'tests/ui/browserAuthPolicy.test.ts',
})


def read_baseline(path, expected_digest):
    payload = path.read_bytes()
    if hashlib.sha256(payload).hexdigest().upper() != expected_digest:
        raise RuntimeError('Baseline digest mismatch: ' + str(path))
    return json.loads(payload.decode('utf-8-sig'))


def capture_rows(root, paths, allowed_deleted):
    rows = []
    for relative in sorted(paths):
        path = root / relative
        if not path.resolve().is_relative_to(root.resolve()):
            raise RuntimeError('Path outside source root: ' + relative)
        if not path.is_file() and relative not in allowed_deleted:
            raise RuntimeError('Unapproved missing source file: ' + relative)
        digest = hashlib.sha256(path.read_bytes()).hexdigest().upper() if path.is_file() else 'DELETED'
        rows.append({'path': relative, 'sha256': digest})
    return rows


def main():
    root = Path(__file__).resolve().parents[1]
    report_dir = root.parents[2] / '文档'
    base_path = report_dir / 'MarketLens-布局图标返修源码清单-20261022.json'
    base = read_baseline(base_path, BASELINE_SHA256)
    paths = {row['path'] for row in base['files']}
    result = subprocess.run(['rg', '--files', 'src', 'tests', 'tools'], cwd=root, text=True, capture_output=True, check=True)
    paths.update(line.replace('\\', '/') for line in result.stdout.splitlines() if line)
    rows = capture_rows(root, paths, ALLOWED_DELETED)
    head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=root, text=True, capture_output=True, check=True).stdout.strip()
    output = report_dir / 'MarketLens-回放与独立拖动源码清单-20261023.json'
    if capture_rows(root, paths, ALLOWED_DELETED) != rows:
        raise RuntimeError('Source changed during manifest capture')
    output.write_text(json.dumps({'phase': '20261023-replay-pane-drawing-repair', 'head': head, 'checkout': str(root), 'files': rows}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'path': str(output), 'entries': len(rows), 'existing': sum(row['sha256'] != 'DELETED' for row in rows), 'deleted': sum(row['sha256'] == 'DELETED' for row in rows), 'sha256': hashlib.sha256(output.read_bytes()).hexdigest().upper()}, ensure_ascii=False))


if __name__ == '__main__':
    main()
