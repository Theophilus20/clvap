"""Add or update translations by key (the locale JSON files are the source of truth).

Usage: python scripts/i18n/add.py   - applies the NEW_STRINGS and DROP tables below, then run `npm run i18n:check`.
"""
import json, pathlib

NEW_STRINGS = {
    "1 more character needed": {"zh": "还需 1 个字符", "ja": "あと 1 文字必要です", "ko": "1자 더 필요합니다", "fr": "Encore 1 caractère", "es": "Falta 1 carácter", "de": "Noch 1 Zeichen", "pt": "Falta 1 caractere", "ru": "Ещё 1 символ"},
    "{n} more characters needed": {"zh": "还需 {n} 个字符", "ja": "あと {n} 文字必要です", "ko": "{n}자 더 필요합니다", "fr": "Encore {n} caractères", "es": "Faltan {n} caracteres", "de": "Noch {n} Zeichen", "pt": "Faltam {n} caracteres", "ru": "Ещё {n} симв."},
    "Still needed:": {"zh": "还需要：", "ja": "未入力：", "ko": "아직 필요한 항목:", "fr": "Il manque :", "es": "Falta:", "de": "Noch erforderlich:", "pt": "Falta:", "ru": "Ещё нужно:"},
    "your name": {"zh": "你的姓名", "ja": "お名前", "ko": "이름", "fr": "votre nom", "es": "tu nombre", "de": "Ihr Name", "pt": "seu nome", "ru": "имя"},
    "a valid email": {"zh": "有效的邮箱", "ja": "有効なメールアドレス", "ko": "올바른 이메일", "fr": "un e-mail valide", "es": "un correo válido", "de": "eine gültige E-Mail-Adresse", "pt": "um e-mail válido", "ru": "корректный email"},
    "a message of at least 20 characters": {"zh": "至少 20 个字符的留言", "ja": "20 文字以上のメッセージ", "ko": "20자 이상의 메시지", "fr": "un message d’au moins 20 caractères", "es": "un mensaje de al menos 20 caracteres", "de": "eine Nachricht mit mindestens 20 Zeichen", "pt": "uma mensagem com pelo menos 20 caracteres", "ru": "сообщение не короче 20 символов"},
    "the human check": {"zh": "人机验证", "ja": "人間であることの確認", "ko": "사람 확인", "fr": "la vérification humaine", "es": "la verificación humana", "de": "die Menschen-Prüfung", "pt": "a verificação humana", "ru": "проверка «я не робот»"},
}

# Keys no longer used by the UI.
DROP: list[str] = []

loc = pathlib.Path(__file__).resolve().parent.parent.parent / "src" / "locales"
for f in sorted(loc.glob("*.json")):
    lang = f.stem
    d = json.loads(f.read_text(encoding="utf-8"))
    for key in DROP:
        d.pop(key, None)
    for key, tr in NEW_STRINGS.items():
        if lang in tr:
            d[key] = tr[lang]
    f.write_text(json.dumps(dict(sorted(d.items(), key=lambda kv: kv[0].lower())), ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"updated {f.name}")
