"""Gera amostras para os testes: tests/amostra.cbz, tests/amostra.cbr, tests/amostra.epub e tests/amostra.fb2.

As páginas das HQs são as mesmas da amostra em PDF (tools/mksample.py), em JPG.
O CBR é um RAR4 "store" (sem compressão), escrito à mão: não existe compressor RAR livre,
mas a leitura passa pelo mesmo caminho (libarchive) dos CBR de verdade.

Uso: python tools/mkfixtures.py
"""
import io, os, struct, sys, time, zipfile, zlib, random, base64
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), '..', 'tests')
random.seed(7)

# ---------- páginas (iguais à amostra em PDF) ----------
import importlib.util
spec = importlib.util.spec_from_file_location('mks', os.path.join(os.path.dirname(__file__), 'mksample.py'))
src = open(spec.origin).read().split('c=canvas.Canvas')[0]  # reaproveita só a função page()
ns = {}
exec(src.replace('import random, io, sys', 'import random, io, sys').replace('from reportlab.pdfgen import canvas', '').replace('from reportlab.lib.utils import ImageReader', ''), ns)
W, H, page = ns['W'], ns['H'], ns['page']

def jpg(im):
    b = io.BytesIO(); im.save(b, 'JPEG', quality=82); return b.getvalue()

pages = [('CAPA', W, H)] + [(i, W, H) for i in range(1, 5)] + [('5-6', W * 2, H)] + [(i, W, H) for i in range(7, 10)]
imgs = [jpg(page(n, w, h)) for n, w, h in pages]
# nomes que exigem ordenação "natural" (2 antes de 10) e uma pasta
names = [f'Saga Teste/pagina {i + 1}.jpg' for i in range(len(imgs))]

# ---------- CBZ ----------
with zipfile.ZipFile(os.path.join(OUT, 'amostra.cbz'), 'w', zipfile.ZIP_DEFLATED) as z:
    for n, d in reversed(list(zip(names, imgs))):  # fora de ordem de propósito
        z.writestr(n, d)
    z.writestr('__MACOSX/Saga Teste/._pagina 1.jpg', b'lixo')
    z.writestr('Saga Teste/info.txt', 'creditos')

# ---------- CBR (RAR 4, store) ----------
def dos_time(t=None):
    lt = time.localtime(t or time.time())
    return ((lt.tm_year - 1980) << 25) | (lt.tm_mon << 21) | (lt.tm_mday << 16) | (lt.tm_hour << 11) | (lt.tm_min << 5) | (lt.tm_sec // 2)

def block(head_type, flags, body):
    size = 7 + len(body)
    hdr = struct.pack('<BHH', head_type, flags, size) + body
    crc = zlib.crc32(hdr) & 0xFFFF
    return struct.pack('<H', crc) + hdr

rar = bytearray(b'Rar!\x1a\x07\x00')
rar += block(0x73, 0x0000, b'\x00' * 6)  # cabeçalho do arquivo
for n, d in zip(names, imgs):
    fname = n.replace('/', '\\').encode('utf-8')
    body = struct.pack('<IIBIIBBHI', len(d), len(d), 2, zlib.crc32(d) & 0xFFFFFFFF, dos_time(), 20, 0x30, len(fname), 0x20) + fname
    rar += block(0x74, 0x8000, body) + d
rar += block(0x7B, 0x4000, b'')
open(os.path.join(OUT, 'amostra.cbr'), 'wb').write(rar)

# ---------- EPUB ----------
PAR = ('Era uma vez uma oficina onde as empilhadeiras contavam histórias à noite. '
       'Cada uma lembrava de cargas, rampas e corredores apertados, e todas concordavam '
       'que o melhor turno era o da madrugada, quando o armazém respirava devagar. ')
def chapter(i, title):
    ps = ''.join(f'<p>{PAR * random.randint(2, 4)}</p>' for _ in range(14))
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="pt-BR">
<head><title>{title}</title></head><body><section epub:type="chapter"><h1>{title}</h1>{ps}</section></body></html>'''
cover = Image.new('RGB', (600, 900), (32, 60, 110)); d = ImageDraw.Draw(cover)
try: F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 56)
except Exception: F = ImageFont.load_default()
d.text((60, 360), 'Livro de\nTeste', fill='white', font=F)
chaps = [('c1.xhtml', 'Capítulo 1 — A oficina'), ('c2.xhtml', 'Capítulo 2 — O turno da noite'), ('c3.xhtml', 'Capítulo 3 — A carga')]
opf = f'''<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="pt-BR">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:quadro-teste-1</dc:identifier><dc:title>Livro de Teste</dc:title>
<dc:creator>Equipe Quadro</dc:creator><dc:language>pt-BR</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
<meta name="cover" content="cover"/></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="cover" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>
{''.join(f'<item id="c{i}" href="{f}" media-type="application/xhtml+xml"/>' for i, (f, _) in enumerate(chaps))}
</manifest><spine>{''.join(f'<itemref idref="c{i}"/>' for i in range(len(chaps)))}</spine></package>'''
nav = '''<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Sumário</title></head><body>
<nav epub:type="toc"><ol>''' + ''.join(f'<li><a href="{f}">{t}</a></li>' for f, t in chaps) + '</ol></nav></body></html>'
with zipfile.ZipFile(os.path.join(OUT, 'amostra.epub'), 'w') as z:
    z.writestr(zipfile.ZipInfo('mimetype'), 'application/epub+zip', compress_type=zipfile.ZIP_STORED)
    z.writestr('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>', compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('OEBPS/content.opf', opf, compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('OEBPS/nav.xhtml', nav, compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('OEBPS/cover.jpg', jpg(cover), compress_type=zipfile.ZIP_DEFLATED)
    for i, (f, t) in enumerate(chaps):
        z.writestr('OEBPS/' + f, chapter(i, t), compress_type=zipfile.ZIP_DEFLATED)

# ---------- FB2 (sem capa: testa a capa tipográfica) ----------
fb2 = f'''<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
<description><title-info><book-title>Contos da Oficina</book-title><author><first-name>Equipe</first-name><last-name>Quadro</last-name></author><lang>pt</lang></title-info></description>
<body>{''.join(f'<section><title><p>Conto {i}</p></title>' + ''.join(f'<p>{PAR * 3}</p>' for _ in range(8)) + '</section>' for i in range(1, 4))}</body></FictionBook>'''
open(os.path.join(OUT, 'amostra.fb2'), 'w', encoding='utf-8').write(fb2)

for f in ['amostra.cbz', 'amostra.cbr', 'amostra.epub', 'amostra.fb2']:
    print(f, os.path.getsize(os.path.join(OUT, f)), 'bytes')
