"""Runs the small programs that the AI writes ("code mode"), without ever giving them to Python.

The program is read as a tree, and only the parts listed here are carried out, one by one. There is no import, no file, no network,
no attribute and no exec, so a program can do nothing except call the functions it is given. Every step and every value has a limit.
"""

import ast
import json
import operator
import re

MAX_CODE, MAX_STEPS, MAX_ITEMS, MAX_TEXT, MAX_NUMBER = 4_000, 200_000, 5_000, 20_000, 10 ** 12
MATHS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod}
COMPARE = {ast.Eq: operator.eq, ast.NotEq: operator.ne, ast.Lt: operator.lt, ast.LtE: operator.le, ast.Gt: operator.gt, ast.GtE: operator.ge,
           ast.In: lambda a, b: a in b, ast.NotIn: lambda a, b: a not in b, ast.Is: operator.is_, ast.IsNot: operator.is_not}
METHODS = {str: {"lower", "upper", "strip", "split", "startswith", "endswith", "title", "capitalize", "count", "join", "replace"},
           dict: {"get", "keys", "values", "items"}, list: {"append", "extend", "count", "index"}, set: {"add"}}
FORMAT = re.compile(r"(,|0?\d)?(\.\d)?[dfs%]?")


class ScriptError(Exception):
    """What went wrong, in words the AI can use to repair its program."""


class _Break(Exception):
    pass


class _Continue(Exception):
    pass


class Script:
    def __init__(self, functions: dict):
        self.steps, self.printed = 0, []
        listed = lambda f: lambda *a, **k: self.keep(list(f(*map(self.items, a), **k)))
        self.names = {
            "len": len, "str": self.text, "int": lambda x=0: self.keep(int(x)), "float": float, "bool": bool, "abs": abs, "round": lambda x, n=0: round(x, max(0, min(6, n))) if n else round(x),
            "list": lambda x=(): self.items(x), "set": lambda x=(): set(self.items(x)), "dict": lambda x=(), **k: dict(x if isinstance(x, dict) else self.items(x), **k), "tuple": lambda x=(): tuple(self.items(x)),
            "sorted": listed(sorted), "reversed": listed(reversed), "enumerate": lambda x, start=0: list(enumerate(self.items(x), start)), "zip": listed(zip), "range": self.range,
            "sum": lambda x, start=0: sum(self.numbers(x), start), "any": lambda x: any(self.items(x)), "all": lambda x: all(self.items(x)),
            "min": lambda *a, **k: min(*map(self.sized, a), **k), "max": lambda *a, **k: max(*map(self.sized, a), **k),
            "print": lambda *a: self.printed.append(self.keep(" ".join(map(self.text, a)))), **functions}
        self.fixed = set(self.names)

    def run(self, code: str):
        """What was printed and the value of the last line."""
        if len(code) > MAX_CODE:
            raise ScriptError(f"The program is longer than {MAX_CODE} characters.")
        try:
            lines = ast.parse(code).body
            value = None
            for line in lines:
                value = self.value(line.value) if isinstance(line, ast.Expr) else self.do(line)
            return self.printed, self.plain(value)
        except ScriptError:
            raise
        except (_Break, _Continue):
            raise ScriptError("break and continue belong in a loop.") from None
        except (RecursionError, MemoryError):
            raise ScriptError("The program is nested too deeply.") from None
        except Exception as e:
            raise ScriptError(f"{type(e).__name__}: {str(e)[:200]}") from None

    # --- limits ---

    def cost(self, n: int = 1) -> None:
        self.steps += n
        if self.steps > MAX_STEPS:
            raise ScriptError("The program does too much work.")

    def sized(self, value):
        """Counts everything inside a value before Python walks through it. A list that holds itself many times also ends here."""
        todo = [value]
        while todo:
            self.cost()
            x = todo.pop()
            if isinstance(x, dict):
                todo += [*x.keys(), *x.values()]
            elif isinstance(x, (list, tuple, set)):
                todo += x
            elif isinstance(x, str):
                self.cost(len(x) // 100)
            elif callable(x):
                raise ScriptError("A function is not a value.")
        return value

    def keep(self, value):
        if isinstance(value, str) and len(value) > MAX_TEXT or isinstance(value, (list, tuple, dict, set)) and len(value) > MAX_ITEMS:
            raise ScriptError("A text or a list is too long.")
        if isinstance(value, (int, float)) and abs(value) > MAX_NUMBER:
            raise ScriptError("A number is too large.")
        return value

    def items(self, value) -> list:
        if not isinstance(value, (list, tuple, set, dict, str, type({}.keys()), type({}.values()), type({}.items()))):
            raise ScriptError("This is not a list.")
        self.cost(len(value))
        return self.sized(self.keep(list(value)))

    def numbers(self, value) -> list:
        out = self.items(value)
        if not all(isinstance(x, (int, float)) for x in out):
            raise ScriptError("sum() needs numbers.")
        return out

    def range(self, *limits) -> list:
        return self.items(list(range(*limits))) if len(range(*limits)) <= MAX_ITEMS else self.keep([0] * (MAX_ITEMS + 1))

    def text(self, value="") -> str:
        return self.keep(str(self.plain(value)))

    def plain(self, value):
        """Sets and views become lists, so that the value can be sent as JSON."""
        if isinstance(value, (set, tuple, type({}.keys()), type({}.values()), type({}.items()))):
            value = list(value)
        return self.sized(value)

    # --- lines ---

    def do(self, node) -> None:
        self.cost()
        match node:
            case ast.Expr():
                self.value(node.value)
            case ast.Assign():
                value = self.value(node.value)
                for target in node.targets:
                    self.put(target, value)
            case ast.AnnAssign(value=ast.expr()):
                self.put(node.target, self.value(node.value))
            case ast.AugAssign():
                self.put(node.target, self.maths(node.op, self.value(node.target), self.value(node.value)))
            case ast.If():
                for line in node.body if self.value(node.test) else node.orelse:
                    self.do(line)
            case ast.For(orelse=[]):
                for item in self.items(self.value(node.iter)):
                    self.cost()
                    self.put(node.target, item)
                    try:
                        for line in node.body:
                            self.do(line)
                    except _Break:
                        break
                    except _Continue:
                        continue
            case ast.Break():
                raise _Break
            case ast.Continue():
                raise _Continue
            case ast.Pass():
                pass
            case _:
                raise ScriptError(f"{type(node).__name__} is not allowed. Use only assignments, if, for and function calls.")

    def put(self, target, value) -> None:
        match target:
            case ast.Name():
                if target.id in self.fixed:
                    raise ScriptError(f"{target.id} is a function and cannot be changed.")
                self.names[target.id] = value
            case ast.Tuple() | ast.List():
                values = self.items(value)
                if len(values) != len(target.elts):
                    raise ScriptError("The number of names and values differs.")
                for t, v in zip(target.elts, values):
                    self.put(t, v)
            case ast.Subscript():
                box = self.value(target.value)
                if not isinstance(box, (dict, list)):
                    raise ScriptError("Only a list or a dictionary can be changed.")
                box[self.value(target.slice)] = value
                self.keep(box)
            case _:
                raise ScriptError("This cannot be assigned.")

    # --- values ---

    def value(self, node):
        self.cost()
        match node:
            case ast.Constant(value=str() | int() | float() | bool() | None):
                return self.keep(node.value)
            case ast.Name():
                if node.id not in self.names:
                    raise ScriptError(f"{node.id} does not exist.")
                return self.names[node.id]
            case ast.List() | ast.Tuple() | ast.Set():
                return {ast.List: list, ast.Tuple: tuple, ast.Set: set}[type(node)](self.value(x) for x in node.elts)
            case ast.Dict():
                if None in node.keys:
                    raise ScriptError("** is not allowed.")
                return {self.value(k): self.value(v) for k, v in zip(node.keys, node.values)}
            case ast.BinOp():
                return self.maths(node.op, self.value(node.left), self.value(node.right))
            case ast.UnaryOp():
                x = self.value(node.operand)
                return not x if isinstance(node.op, ast.Not) else -x if isinstance(node.op, ast.USub) else x
            case ast.BoolOp():
                for part in node.values:
                    x = self.value(part)
                    if bool(x) == isinstance(node.op, ast.Or):
                        return x
                return x
            case ast.Compare():
                left = self.sized(self.value(node.left))
                for op, part in zip(node.ops, node.comparators):
                    right = self.sized(self.plain(self.value(part)))
                    if not COMPARE[type(op)](left, right):
                        return False
                    left = right
                return True
            case ast.IfExp():
                return self.value(node.body if self.value(node.test) else node.orelse)
            case ast.Subscript():
                box = self.value(node.value)
                if isinstance(node.slice, ast.Slice):
                    self.cost(len(box) // 10)
                    return box[slice(*(x and self.value(x) for x in (node.slice.lower, node.slice.upper, node.slice.step)))]
                return box[self.value(node.slice)]
            case ast.JoinedStr():
                text = self.keep("".join(self.keep(self.part(x)) for x in node.values))
                self.cost(len(text) // 10)
                return text
            case ast.ListComp() | ast.GeneratorExp():
                return self.keep(self.each(node, lambda: self.value(node.elt)))
            case ast.SetComp():
                return set(self.each(node, lambda: self.value(node.elt)))
            case ast.DictComp():
                return dict(self.each(node, lambda: (self.value(node.key), self.value(node.value))))
            case ast.Lambda():
                return self.small_function(node)
            case ast.Call():
                return self.call(node)
            case ast.Attribute(attr="get"):  # max(counts, key=counts.get)
                box = self.value(node.value)
                if not isinstance(box, dict):
                    raise ScriptError("Only a dictionary has .get")
                return lambda key, other=None: box.get(key, other)
            case ast.Attribute():
                raise ScriptError(f'Write record["{node.attr}"] to read a field.')
            case _:
                raise ScriptError(f"{type(node).__name__} is not allowed.")

    def maths(self, op, a, b):
        if type(op) not in MATHS:
            raise ScriptError("Only + - * / // and % are allowed.")
        if not isinstance(op, ast.Add) and not (isinstance(a, (int, float)) and isinstance(b, (int, float))):
            raise ScriptError("Only numbers can be calculated.")  # also no "x" * 1000000 and no "%99999d" % 1
        if isinstance(a, (str, list, tuple)):
            self.cost(len(a) // 10)
        return self.keep(MATHS[type(op)](a, b))

    def part(self, node) -> str:
        if isinstance(node, ast.Constant):
            return node.value
        x, form = self.value(node.value), "".join(self.part(p) for p in node.format_spec.values) if node.format_spec else ""
        if not FORMAT.fullmatch(form):
            raise ScriptError("This number format is not allowed.")
        return format(x, form) if form else self.text(x)

    def each(self, node, make) -> list:
        """The loops inside [x for x in list if test]. Their names do not stay."""
        before, out = dict(self.names), []

        def loop(rest):
            if not rest:
                out.append(make())
                self.keep(out)
                return
            for item in self.items(self.value(rest[0].iter)):
                self.cost()
                self.put(rest[0].target, item)
                if all(self.value(test) for test in rest[0].ifs):
                    loop(rest[1:])

        loop(node.generators)
        self.names = before
        return out

    def small_function(self, node: ast.Lambda):
        names = [a.arg for a in node.args.args]

        def function(*values):
            before = self.names
            self.names = {**before, **dict(zip(names, values, strict=True))}
            try:
                return self.value(node.body)
            finally:
                self.names = before
        return function

    def call(self, node: ast.Call):
        if any(isinstance(a, ast.Starred) for a in node.args) or any(k.arg is None for k in node.keywords):
            raise ScriptError("* and ** are not allowed.")
        if isinstance(node.func, ast.Name):
            function = self.value(node.func)
            if not callable(function):
                raise ScriptError(f"{node.func.id} is not a function.")
        elif isinstance(node.func, ast.Attribute):
            box, name = self.value(node.func.value), node.func.attr
            if name not in METHODS.get(type(box), ()):
                raise ScriptError(f".{name}() is not allowed here.")
            function = getattr(box, name)
        else:
            raise ScriptError("Only named functions can be called.")
        args, named = [self.value(a) for a in node.args], {k.arg: self.value(k.value) for k in node.keywords}
        if isinstance(node.func, ast.Attribute):
            self.cost(len(box) // 50)
            for a in args:
                self.sized(a)
            if name == "replace" and len(box) * (len(str(args[-1])) + 1) > MAX_TEXT * 10 or name == "join" and sum(len(x) for x in self.items(args[0])) + len(box) * len(args[0]) > MAX_TEXT:
                raise ScriptError("A text is too long.")
            out = function(*args, **named)
            self.keep(box)
            self.cost(len(out) if isinstance(out, list) else 1)
            return self.keep(out)
        return function(*args, **named)


def shown(value, limit: int = 12_000) -> str:
    """A result for the AI, as JSON and not too long."""
    try:
        text = json.dumps(value, ensure_ascii=False, default=str)
    except TypeError:  # a pair of values as the key of a dictionary
        text = str(value)
    return text if len(text) <= limit else text[:limit] + " ... (cut off: count or filter in the program)"
