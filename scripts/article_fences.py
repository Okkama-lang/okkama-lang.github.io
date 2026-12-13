"""Keep Okkama's website rendering when GitHub uses TypeScript highlighting."""
import re


def read_article(path):
    def restore(match):
        fence, invalid = match.groups()
        label = "{.okkama .intentionally-invalid}" if invalid else "okkama"
        return fence + label

    return re.sub(
        r"^(```)typescript okkama( intentionally-invalid)?$",
        restore,
        path.read_text(),
        flags=re.MULTILINE,
    )
