from pathlib import Path
import json
root = Path(__file__).parent
template = (root / 'worker.template.js').read_text(encoding='utf-8')
for marker, filename in [('__APP_HTML__', 'index.html'), ('__APP_JS__', 'dist/app.js'), ('__APP_CSS__', 'dist/app.css'), ('__APP_ICON__', 'favicon.svg')]:
    template = template.replace(marker, json.dumps((root / filename).read_text(encoding='utf-8'), ensure_ascii=False))
(root / 'worker.js').write_text(template, encoding='utf-8')
print('Worker built successfully')
