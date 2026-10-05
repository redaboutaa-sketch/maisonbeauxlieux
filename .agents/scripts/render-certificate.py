from pathlib import Path
import fitz

document = fitz.open("client/public/qualiopi-certificat.pdf")
output = Path(".agents/outputs")
output.mkdir(parents=True, exist_ok=True)
for index, page in enumerate(document):
    page.get_pixmap(matrix=fitz.Matrix(1.7, 1.7)).save(output / f"certificate-{index + 1}.png")
print(f"Rendered {len(document)} page(s)")
