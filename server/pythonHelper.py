import ast
import builtins
import json
import re
import sys


BUILTIN_NAMES = set(dir(builtins)) | {
    "__name__",
    "__file__",
    "__doc__",
    "__package__",
}


def get_line(lines, lineno):
    if 1 <= lineno <= len(lines):
        return lines[lineno - 1]
    return ""


def make_error(category, severity, message, line, col, snippet, root_cause, what, why, which, how, learn, solution, corrected=None):
    item = {
        "category": category,
        "severity": severity,
        "message": message,
        "line": max(1, int(line or 1)),
        "column": int(col) if col is not None else None,
        "codeSnippet": snippet,
        "rootCause": root_cause,
        "explanation": {
            "whatHappened": what,
            "whyItHappened": why,
            "whichPartCausedIt": which,
            "howToSolve": how,
            "whatToLearn": learn,
        },
        "suggestedSolution": solution,
        "source": "ast",
    }
    if corrected:
        item["correctedExample"] = corrected
    return item


def analyze_python(source):
    lines = source.splitlines()
    errors = []
    structure = {
        "variables": [],
        "functions": [],
        "loops": [],
        "imports": [],
        "lineCount": len(lines),
        "nonEmptyLines": sum(1 for l in lines if l.strip()),
        "complexity": {
            "time": "O(1)",
            "space": "O(1)",
            "basis": "AST-Verified Structural Bound",
            "rationale": "No loops or recursive calls detected in the AST.",
            "maxLoopDepth": 0,
            "hasRecursion": False,
        },
    }

    try:
        tree = ast.parse(source)
    except SyntaxError as exc:
        lineno = exc.lineno or 1
        col = exc.offset
        snippet = get_line(lines, lineno)
        msg = exc.msg or "invalid syntax"
        corrected = None
        root = "Python's parser could not understand the syntax structure on this line."
        how = "Check punctuation (colons, parentheses, quotes, commas) and indentation around this line."
        learn = "Python uses colons (:) and consistent indentation to define blocks, and requires every bracket and quote to be closed."

        if "expected ':'" in msg or (
            re.match(r"^\s*(def|class|if|elif|else|for|while|try|except|finally|with)\b", snippet)
            and not snippet.rstrip().endswith(":")
        ):
            root = "Missing colon ':' at the end of a compound statement header."
            how = "Add a colon ':' at the end of the line."
            corrected = snippet.rstrip() + ":"
            learn = "Every block header (if, for, while, def, class, try, except, with) must end with ':' in Python."
        elif "unexpected indent" in msg or "IndentationError" in exc.__class__.__name__:
            root = "Inconsistent indentation level detected by Python's parser."
            how = "Align this line with the surrounding block using 4 spaces per indentation level."
            learn = "Python defines code blocks strictly by indentation. Mixing tabs and spaces or misaligning lines causes IndentationError."
        elif "was never closed" in msg or "unterminated" in msg:
            root = "An opening bracket, parenthesis, brace, or string quote was never closed."
            how = "Find the matching opening token and add the closing symbol."
            learn = "Every '(', '[', '{', single quote, or double quote must have a matching closing character."
        elif "Missing parentheses in call to 'print'" in msg:
            root = "Python 2 style print statement used in Python 3."
            how = "Wrap the printed expression in parentheses, e.g., print(value)."
            match = re.match(r"^(\s*)print\s+(.+)$", snippet)
            if match:
                corrected = f"{match.group(1)}print({match.group(2)})"
            learn = "In Python 3, print() is a function and requires parentheses."
        elif "invalid syntax. Maybe you meant '=='" in msg:
            root = "Assignment operator '=' used inside a condition instead of comparison operator '=='."
            how = "Replace '=' with '==' when comparing values."
            corrected = re.sub(r"(?<!=)=(?!=)", "==", snippet, count=1)
            learn = "Use '=' to assign a value to a variable and '==' to test equality."

        errors.append(make_error(
            "Syntax Error",
            "error",
            f"{exc.__class__.__name__}: {msg}",
            lineno,
            col,
            snippet,
            root,
            f"Python stopped parsing at line {lineno} because the code breaks Python grammar rules ({msg}).",
            root,
            snippet.strip() or f"Line {lineno}",
            how,
            learn,
            how,
            corrected,
        ))
        structure["complexity"]["basis"] = "Heuristic Estimate"
        structure["complexity"]["rationale"] = "AST could not be built due to a syntax error."
        return {"errors": errors, "structure": structure, "parsed": False}

    # AST succeeded — extract structure and run scope + static checks
    global_defs = set(BUILTIN_NAMES)
    imported_names = {}
    used_names = set()
    func_names = set()

    def record_target(target, scope, kind="variable"):
        if isinstance(target, ast.Name):
            if scope == "module":
                global_defs.add(target.id)
            structure["variables"].append({
                "name": target.id,
                "line": target.lineno,
                "scope": scope,
                "kind": kind,
            })
        elif isinstance(target, (ast.Tuple, ast.List)):
            for elt in target.elts:
                record_target(elt, scope, kind)

    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            global_defs.add(node.name)
            func_names.add(node.name)
            params = [a.arg for a in node.args.args]
            structure["functions"].append({
                "name": node.name,
                "line": node.lineno,
                "endLine": getattr(node, "end_lineno", node.lineno),
                "params": params,
            })
        elif isinstance(node, ast.ClassDef):
            global_defs.add(node.name)
        elif isinstance(node, ast.Import):
            for alias in node.names:
                bound = alias.asname or alias.name.split(".")[0]
                global_defs.add(bound)
                imported_names[bound] = node.lineno
                structure["imports"].append({"name": alias.name, "line": node.lineno})
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            for alias in node.names:
                if alias.name == "*":
                    continue
                bound = alias.asname or alias.name
                global_defs.add(bound)
                imported_names[bound] = node.lineno
                structure["imports"].append({"name": f"{mod}.{alias.name}" if mod else alias.name, "line": node.lineno})
        elif isinstance(node, ast.Assign):
            for t in node.targets:
                record_target(t, "module", "assignment")
        elif isinstance(node, ast.AnnAssign):
            record_target(node.target, "module", "annotated")
        elif isinstance(node, (ast.For, ast.AsyncFor)):
            record_target(node.target, "module", "loop variable")

    # Walk scopes carefully to detect undefined names, loops, recursion, and bugs
    max_loop_depth = 0
    has_recursion = False
    reported_undef = set()

    def collect_assigned(node):
        names = set()
        for child in ast.walk(node):
            if isinstance(child, ast.Name) and isinstance(child.ctx, ast.Store):
                names.add(child.id)
            elif isinstance(child, ast.ExceptHandler) and child.name:
                names.add(child.name)
            elif isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                names.add(child.name)
            elif isinstance(child, ast.Import):
                for alias in child.names:
                    names.add(alias.asname or alias.name.split(".")[0])
            elif isinstance(child, ast.ImportFrom):
                for alias in child.names:
                    names.add(alias.asname or alias.name)
        return names

    def collect_comprehension_targets(comp_node):
        names = set()
        for gen in comp_node.generators:
            for c in ast.walk(gen.target):
                if isinstance(c, ast.Name):
                    names.add(c.id)
        return names

    def visit(node, scope_names, scope_name="module", loop_depth=0, current_func=None):
        nonlocal max_loop_depth, has_recursion

        if isinstance(node, (ast.For, ast.AsyncFor, ast.While)):
            depth = loop_depth + 1
            if depth > max_loop_depth:
                max_loop_depth = depth
            structure["loops"].append({
                "type": "while" if isinstance(node, ast.While) else "for",
                "line": node.lineno,
                "nestingDepth": depth,
            })
            next_scope = set(scope_names)
            if isinstance(node, (ast.For, ast.AsyncFor)):
                for c in ast.walk(node.target):
                    if isinstance(c, ast.Name):
                        next_scope.add(c.id)
            for child in ast.iter_child_nodes(node):
                visit(child, next_scope, scope_name, depth, current_func)
            return

        if isinstance(node, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
            next_scope = set(scope_names) | collect_comprehension_targets(node)
            depth = loop_depth + 1
            if depth > max_loop_depth:
                max_loop_depth = depth
            for child in ast.iter_child_nodes(node):
                visit(child, next_scope, scope_name, depth, current_func)
            return

        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            local_params = (
                [a.arg for a in node.args.posonlyargs]
                + [a.arg for a in node.args.args]
                + [a.arg for a in node.args.kwonlyargs]
            )
            if node.args.vararg:
                local_params.append(node.args.vararg.arg)
            if node.args.kwarg:
                local_params.append(node.args.kwarg.arg)
            for p in local_params:
                structure["variables"].append({
                    "name": p,
                    "line": node.lineno,
                    "scope": node.name,
                    "kind": "parameter",
                })
            # Check mutable defaults
            for default in list(node.args.defaults) + [d for d in node.args.kw_defaults if d is not None]:
                if isinstance(default, (ast.List, ast.Dict, ast.Set)):
                    snippet = get_line(lines, node.lineno)
                    errors.append(make_error(
                        "Logical Mistake",
                        "warning",
                        f"Mutable default argument in function '{node.name}'",
                        node.lineno,
                        node.col_offset + 1,
                        snippet,
                        "Default parameter values are evaluated once when the function is defined, not on each call.",
                        f"Function '{node.name}' uses a mutable literal (list, dict, or set) as a default argument.",
                        "All calls that omit this argument will share and mutate the same object in memory.",
                        snippet.strip(),
                        "Use None as the default value and initialize a new list/dict/set inside the function body.",
                        "Mutable defaults are a classic Python gotcha that cause state to leak across function calls.",
                        "Replace the default with None and add `if param is None: param = []` inside the function.",
                    ))
            func_scope = set(scope_names) | set(local_params) | collect_assigned(node)
            if scope_name != "module":
                structure["functions"].append({
                    "name": node.name,
                    "line": node.lineno,
                    "endLine": getattr(node, "end_lineno", node.lineno),
                    "params": local_params,
                })
            for stmt in node.body:
                visit(stmt, func_scope, node.name, 0, node.name)
            return

        if isinstance(node, ast.Lambda):
            l_params = [a.arg for a in node.args.args]
            visit(node.body, set(scope_names) | set(l_params), scope_name, loop_depth, current_func)
            return

        if isinstance(node, ast.ClassDef):
            class_scope = set(scope_names) | collect_assigned(node)
            for stmt in node.body:
                visit(stmt, class_scope, node.name, loop_depth, None)
            return

        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
            used_names.add(node.id)
            if node.id not in scope_names and (node.id, node.lineno) not in reported_undef:
                reported_undef.add((node.id, node.lineno))
                snippet = get_line(lines, node.lineno)
                is_call_hint = f"{node.id}(" in snippet
                errors.append(make_error(
                    "Missing Function" if is_call_hint else "Undefined Variable",
                    "error",
                    f"NameError: name '{node.id}' is not defined",
                    node.lineno,
                    node.col_offset + 1,
                    snippet,
                    f"The identifier '{node.id}' is referenced before it has been assigned, imported, or defined in scope.",
                    f"Your code tries to read or call '{node.id}', which Python cannot find in the current or global scope.",
                    "Common causes include typos in variable/function names, forgetting to import a module, or using a variable defined only inside another function.",
                    snippet.strip(),
                    f"Define or import '{node.id}' before line {node.lineno}, or fix its spelling if it is a typo.",
                    "Python resolves names from Local -> Enclosing -> Global -> Built-in (LEGB rule).",
                    f"Check spelling of '{node.id}' or declare/import it before use.",
                ))

        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                if current_func and node.func.id == current_func:
                    has_recursion = True
                if node.func.id in ("eval", "exec"):
                    snippet = get_line(lines, node.lineno)
                    errors.append(make_error(
                        "Security Warning",
                        "warning",
                        f"Unsafe dynamic code execution using '{node.func.id}()'",
                        node.lineno,
                        node.col_offset + 1,
                        snippet,
                        f"'{node.func.id}()' executes arbitrary Python code strings.",
                        f"Line {node.lineno} calls {node.func.id}(), which can run untrusted code.",
                        "If user input reaches this call, an attacker could execute arbitrary commands on the host.",
                        snippet.strip(),
                        "Use safer alternatives like ast.literal_eval() for data parsing or explicit dictionaries/mappings.",
                        "Avoid eval/exec unless strictly sandboxed with trusted inputs only.",
                        "Replace eval()/exec() with ast.literal_eval() or explicit logic.",
                    ))
            elif isinstance(node.func, ast.Attribute):
                if node.func.attr == "system" and isinstance(node.func.value, ast.Name) and node.func.value.id == "os":
                    snippet = get_line(lines, node.lineno)
                    errors.append(make_error(
                        "Security Warning",
                        "warning",
                        "Potentially unsafe shell call 'os.system()'",
                        node.lineno,
                        node.col_offset + 1,
                        snippet,
                        "os.system() spawns a shell which is vulnerable to command injection.",
                        f"Line {node.lineno} invokes os.system().",
                        "Unvalidated arguments passed to a shell can execute unintended commands.",
                        snippet.strip(),
                        "Prefer subprocess.run([...], shell=False) with an explicit argument list.",
                        "Always avoid shell=True and string-interpolated shell commands.",
                        "Use subprocess.run([...], shell=False) instead of os.system().",
                    ))

        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)):
            if isinstance(node.right, ast.Constant) and node.right.value == 0:
                snippet = get_line(lines, node.lineno)
                errors.append(make_error(
                    "Runtime Error",
                    "error",
                    "ZeroDivisionError: literal division by zero detected",
                    node.lineno,
                    node.col_offset + 1,
                    snippet,
                    "A numeric expression divides directly by 0.",
                    f"Line {node.lineno} attempts to divide or take modulo by zero.",
                    "Division by zero is mathematically undefined and always raises ZeroDivisionError in Python.",
                    snippet.strip(),
                    "Ensure the divisor is non-zero before performing division (e.g., `if divisor != 0:`).",
                    "Always guard division/modulo operations when the denominator may be zero.",
                    "Change the divisor or add a zero check before dividing.",
                ))

        if isinstance(node, ast.ExceptHandler) and node.type is None:
            snippet = get_line(lines, node.lineno)
            errors.append(make_error(
                "Logical Mistake",
                "warning",
                "Bare 'except:' clause catches all exceptions including system exits",
                node.lineno,
                node.col_offset + 1,
                snippet,
                "A bare except hides KeyboardInterrupt, SystemExit, and unrelated programming bugs.",
                f"Line {node.lineno} uses `except:` without specifying an exception type.",
                "Catching every possible exception silently makes debugging difficult and prevents clean interruption.",
                snippet.strip(),
                "Catch a specific exception type such as `except ValueError as err:` or `except Exception as err:`.",
                "Always catch the narrowest exception type you know how to handle.",
                "Replace `except:` with `except Exception as err:` or a specific exception class.",
                "except Exception as err:",
            ))

        if isinstance(node, ast.Compare):
            for op, comp in zip(node.ops, node.comparators):
                if isinstance(op, (ast.Eq, ast.NotEq)) and isinstance(comp, ast.Constant) and comp.value is None:
                    snippet = get_line(lines, node.lineno)
                    errors.append(make_error(
                        "Style / Quality",
                        "info",
                        "Use 'is None' / 'is not None' instead of '== None'",
                        node.lineno,
                        node.col_offset + 1,
                        snippet,
                        "PEP 8 recommends identity checks when comparing with the singleton None.",
                        f"Line {node.lineno} checks equality with None using == or !=.",
                        "Custom __eq__ implementations can behave unexpectedly with None; 'is' checks exact identity.",
                        snippet.strip(),
                        "Use `is None` or `is not None`.",
                        "In Python, None is a singleton, so always compare using `is` / `is not`.",
                        "Replace `== None` with `is None` (or `!= None` with `is not None`).",
                    ))

        for child in ast.iter_child_nodes(node):
            visit(child, scope_names, scope_name, loop_depth, current_func)

    visit(tree, global_defs, "module", 0, None)

    # Check unused imports
    for name, lineno in imported_names.items():
        if name not in used_names:
            errors.append(make_error(
                "Style / Quality",
                "info",
                f"Imported name '{name}' is never used",
                lineno,
                1,
                get_line(lines, lineno),
                "An imported module or symbol has no references in the rest of the file.",
                f"'{name}' is imported on line {lineno} but never used.",
                "Unused imports clutter code and slow down module loading slightly.",
                get_line(lines, lineno).strip(),
                f"Remove the unused import '{name}' if it is not needed.",
                "Clean imports make dependencies obvious to anyone reading the program.",
                f"Remove unused import '{name}'.",
            ))

    # Complexity calculation from real AST traversal
    if has_recursion and max_loop_depth >= 1:
        time_c = "O(n * 2^n) or O(n log n) (depends on branching)"
        rationale = f"AST detected both recursive self-calls and nested loop depth {max_loop_depth}. Exact bound depends on input shrinking."
    elif has_recursion:
        time_c = "O(n) to O(2^n) (recursive)"
        rationale = "AST detected direct recursive function calls; exact time depends on number of recursive calls per step."
    elif max_loop_depth == 0:
        time_c = "O(1)"
        rationale = "AST verified zero loops and no direct recursion."
    elif max_loop_depth == 1:
        time_c = "O(n)"
        rationale = "AST verified a maximum loop nesting depth of 1."
    elif max_loop_depth == 2:
        time_c = "O(n^2)"
        rationale = "AST verified a maximum loop nesting depth of 2."
    else:
        time_c = f"O(n^{max_loop_depth})"
        rationale = f"AST verified a maximum loop nesting depth of {max_loop_depth}."

    space_c = "O(n) call stack" if has_recursion else ("O(n) or O(1)" if len(structure["variables"]) > 0 else "O(1)")
    structure["complexity"] = {
        "time": time_c,
        "space": space_c,
        "basis": "AST-Verified Structural Bound",
        "rationale": rationale,
        "maxLoopDepth": max_loop_depth,
        "hasRecursion": has_recursion,
    }

    return {"errors": errors, "structure": structure, "parsed": True}


def main():
    source = sys.stdin.read()
    result = analyze_python(source)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
