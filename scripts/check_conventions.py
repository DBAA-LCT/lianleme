# 作者：DBAA-LCT｜检查项目文件头与环境配置
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREFIX = {
    ext: "#"
    for ext in [
        ".py",
        ".mako",
        ".toml",
        ".ini",
        ".yml",
        ".yaml",
        ".ps1",
        ".sh",
        ".conf",
    ]
}
PREFIX.update(dict.fromkeys([".js", ".mjs", ".ts"], "//"))
PREFIX.update(dict.fromkeys([".html", ".wxml", ".md"], "<!--"))
PREFIX.update(dict.fromkeys([".css", ".wxss"], "/*"))
PREFIX[".sql"] = "--"


def prefix(path):
    if path.name in {
        ".editorconfig",
        ".gitignore",
        ".dockerignore",
        ".env.example",
        "Dockerfile",
    }:
        return "#"
    return PREFIX.get(path.suffix)


def is_private_env(path):
    name = path.name.lower()
    return name != ".env.example" and (name == ".env" or name.startswith(".env."))


def main():
    entries = (
        subprocess.check_output(
            ["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=ROOT
        )
        .decode()
        .split("\0")
    )
    tracked = subprocess.check_output(
        ["git", "ls-files", "-z"], cwd=ROOT
    ).decode().split("\0")
    errors = [
        f"{entry} 包含本地环境配置，请从 Git 索引移除，保留 .env.example 模板"
        for entry in tracked
        if is_private_env(Path(entry))
    ]
    count = 0
    for entry in entries:
        path = ROOT / entry
        mark = prefix(path)
        if not mark or not path.is_file():
            continue
        source = path.read_text(encoding="utf-8-sig")
        lines = source.splitlines()
        index = int(source.startswith("#!"))
        # Alembic 在 Windows 按系统编码读取配置，文件头须兼容 GBK 和 UTF-8。
        expected = (
            "# 署名 DBAA-LCT | "
            if path.name == "alembic.ini"
            else mark + " 作者：DBAA-LCT｜"
        )
        if len(lines) <= index or not lines[index].startswith(expected):
            errors.append(f"{entry} 缺少中文作者与职责注释")
        count += 1
    if errors:
        raise SystemExit("\n".join(errors))
    print(f"已检查 {count} 个文件的文件头。")


if __name__ == "__main__":
    main()
