"""Lists newly declared variable names with fewer than three words.

As a PostToolUse hook (Edit|Write) it reads the event from stdin and tells Claude about short
names that the edit added. It never blocks, and any error ends it silently.
By hand:  python check_short_names.py --since <git-ref>
          lists short names in lines added since that ref, untracked files included.
The rule and its exceptions are in ~/.claude/CLAUDE_NAMING.md.
"""
import collections, json, os, re, subprocess, sys

ALLOWED_SHORT_NAMES = {"i", "j", "k", "x", "y", "z", "T", "_", "self", "cls", "this", "args", "kwargs"}
MINIMUM_WORD_COUNT = 3
LANGUAGE_BY_EXTENSION = {".cs": "csharp", ".gd": "gdscript", ".py": "python", ".js": "script",
                         ".jsx": "script", ".ts": "script", ".tsx": "script", ".mjs": "script"}
NOT_CSHARP_TYPES = set("return new throw await yield else using namespace goto case in is as not and or out "
                       "ref when where select from class struct enum interface record event delegate "
                       "operator get set init public private protected internal static readonly const "
                       "virtual override abstract sealed async partial var if while for foreach switch "
                       "typeof nameof default params base this do try finally".split())
CSHARP_TYPE = r"[A-Za-z_][\w.]*(?:<[^;={}()]*?>)?(?:\[[,\s]*\])*\??"


def word_count(declared_name):
    bare_name = re.sub(r"^(?:m_|s_|_+|k(?=[A-Z]))", "", declared_name)
    return len(re.findall(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+", bare_name))


def without_text_and_comments(source_text, source_language):
    if source_language in ("python", "gdscript"):
        source_text = re.sub(r'("""|\'\'\')[\s\S]*?\1', '""', source_text)
    else:
        source_text = re.sub(r"/\*[\s\S]*?\*/", " ", source_text)
    source_text = re.sub(r'"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'', '""', source_text)
    comment_start = r"#.*" if source_language in ("python", "gdscript") else r"//.*"
    return re.sub(comment_start, "", source_text)


def split_parameters(parameter_text):
    nesting_depth, current_part, finished_parts = 0, "", []
    for one_character in parameter_text:
        nesting_depth += (one_character in "<([{") - (one_character in ">)]}")
        if one_character == "," and nesting_depth == 0:
            finished_parts.append(current_part)
            current_part = ""
        else:
            current_part += one_character
    return [one_part.strip() for one_part in finished_parts + [current_part] if one_part.strip()]


def declared_names(source_text, source_language):
    source_text = without_text_and_comments(source_text, source_language)
    found_names = []
    if source_language == "csharp":
        for one_match in re.finditer(rf"(?<![\w.])({CSHARP_TYPE})\s+([A-Za-z_]\w*)\s*(?==(?![=>])|;|\{{\s*(?:get|set|init)|=>|\bin\b)", source_text):
            if one_match[1] == "var" or one_match[1] not in NOT_CSHARP_TYPES:
                found_names.append(one_match[2])
        for one_match in re.finditer(r"([^\n;{}]*?)\b\w+(?:<[^()<>]*>)?\s*\(([^()]*)\)\s*(?:where [^{;]*)?(?:\{|=>|\n\s*\{|:\s*(?:base|this))", source_text):
            if re.search(r"\b(?:override|new|return|if|while|for|foreach|switch|using|lock|catch)\b", one_match[0].split("(")[0]):
                continue
            for one_parameter in split_parameters(one_match[2]):
                parameter_match = re.match(rf"(?:\[[^\]]*\]\s*)?(?:(?:this|ref|out|in|params)\s+)*({CSHARP_TYPE})\s+([A-Za-z_]\w*)\s*(?:=.*)?$", one_parameter, re.S)
                if parameter_match and parameter_match[1] not in NOT_CSHARP_TYPES:
                    found_names.append(parameter_match[2])
    elif source_language == "gdscript":
        found_names += re.findall(r"\b(?:var|const)\s+([A-Za-z_]\w*)", source_text)
        found_names += re.findall(r"\bfor\s+([A-Za-z_]\w*)(?:\s*:\s*\w+)?\s+in\b", source_text)
        for one_match in re.finditer(r"\bfunc\s+(\w+)\s*\(([^()]*)\)", source_text):
            if not one_match[1].startswith("_"):  # engine callbacks fix their parameter names
                found_names += [re.split(r"[:=\s]", one_parameter)[0] for one_parameter in split_parameters(one_match[2])]
    elif source_language == "python":
        found_names += re.findall(r"^[ \t]*([A-Za-z_]\w*)\s*(?::[^=\n]+)?=(?!=)", source_text, re.M)
        found_names += re.findall(r"\bself\.([A-Za-z_]\w*)\s*(?::[^=\n]+)?=(?!=)", source_text)
        for one_group in re.findall(r"^[ \t]*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)+)\s*=(?!=)", source_text, re.M):
            found_names += re.findall(r"\w+", one_group)
        for one_group in re.findall(r"\bfor\s+([\w\s,()]+?)\s+in\b", source_text):
            found_names += re.findall(r"\w+", one_group)
        found_names += re.findall(r"\bas\s+([A-Za-z_]\w*)\s*[:,)]", source_text)
        for one_match in re.finditer(r"\bdef\s+(\w+)\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)", source_text):
            if not re.match(r"__\w+__$", one_match[1]) or one_match[1] == "__init__":
                found_names += [re.split(r"[:=\s]", one_parameter.lstrip("*"))[0] for one_parameter in split_parameters(one_match[2])]
    else:
        found_names += re.findall(r"\b(?:let|const|var)\s+([A-Za-z_$][\w$]*)", source_text)
        for one_match in re.finditer(r"\bfunction\b\s*\w*\s*\(([^()]*)\)|\(([^()]*)\)\s*(?::[^=\n{]+)?=>", source_text):
            found_names += [re.split(r"[?:=\s]", one_parameter.lstrip("."))[0] for one_parameter in split_parameters(one_match[1] or one_match[2] or "")]
    return [one_name for one_name in found_names if re.match(r"[A-Za-z_]\w*$", one_name)]


def added_short_names(old_source_text, new_source_text, source_language):
    old_name_counts = collections.Counter(declared_names(old_source_text, source_language))
    new_name_counts = collections.Counter(declared_names(new_source_text, source_language))
    return sorted(one_name for one_name, name_count in new_name_counts.items()
                  if name_count > old_name_counts[one_name] and one_name not in ALLOWED_SHORT_NAMES
                  and word_count(one_name) < MINIMUM_WORD_COUNT)


def git_output(folder_path, *git_arguments):
    git_result = subprocess.run(["git", "-C", folder_path, *git_arguments], capture_output=True,
                                text=True, encoding="utf-8", errors="replace", timeout=10)
    return git_result.stdout if git_result.returncode == 0 else ""


def run_as_hook():
    hook_event = json.loads(sys.stdin.buffer.read().decode("utf-8-sig"))
    tool_input = hook_event.get("tool_input") or {}
    edited_file_path = tool_input.get("file_path") or ""
    source_language = LANGUAGE_BY_EXTENSION.get(os.path.splitext(edited_file_path)[1].lower())
    if not source_language:
        return
    if "content" in tool_input:
        folder_path, file_name = os.path.split(edited_file_path)
        old_source_text, new_source_text = git_output(folder_path, "show", f"HEAD:./{file_name}"), tool_input["content"]
    else:
        old_source_text, new_source_text = tool_input.get("old_string") or "", tool_input.get("new_string") or ""
    short_name_list = added_short_names(old_source_text, new_source_text, source_language)
    if not short_name_list:
        return
    shown_names = ", ".join(short_name_list[:25]) + (" and more" if len(short_name_list) > 25 else "")
    feedback_text = (f"Short-name check: this edit to {os.path.basename(edited_file_path)} declares names with fewer than "
                     f"three words: {shown_names}. Rename the new ones so that each has at least three meaningful words "
                     "(~/.claude/CLAUDE_NAMING.md), before you go on. Leave a name only if it already existed or a framework or outside "
                     "format requires it. Don't pad.")
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": feedback_text}}))


def run_by_hand(git_reference):
    repository_root = git_output(".", "rev-parse", "--show-toplevel").strip()
    if not repository_root or not git_output(repository_root, "rev-parse", "--verify", git_reference):
        sys.exit(f"Not a git repo, or no such ref: {git_reference}")
    changed_paths = git_output(repository_root, "diff", "--name-only", "--diff-filter=d", git_reference).splitlines()
    changed_paths += git_output(repository_root, "ls-files", "--others", "--exclude-standard").splitlines()
    total_name_count = 0
    for changed_path in changed_paths:
        source_language = LANGUAGE_BY_EXTENSION.get(os.path.splitext(changed_path)[1].lower())
        if not source_language:
            continue
        with open(os.path.join(repository_root, changed_path), encoding="utf-8", errors="replace") as source_file:
            new_source_text = source_file.read()
        short_name_list = added_short_names(git_output(repository_root, "show", f"{git_reference}:{changed_path}"), new_source_text, source_language)
        total_name_count += len(short_name_list)
        if short_name_list:
            print(f"{changed_path}: {', '.join(short_name_list)}")
    print(f"{total_name_count} new short names")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--since":
        run_by_hand(sys.argv[2])
    else:
        try:
            run_as_hook()
        except Exception:
            pass
