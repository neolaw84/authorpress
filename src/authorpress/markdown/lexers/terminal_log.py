"""Custom Pygments lexer for military/system telemetry logs and CLI sessions."""

from __future__ import annotations

from pygments.lexer import RegexLexer, words
from pygments.token import Comment, Generic, Keyword, Name, Number, Operator, String, Text


class TerminalLogLexer(RegexLexer):
    """Highlights structured system logs, telemetry lines, and interactive AI CLI transcripts."""

    name = "TerminalLog"
    aliases = ["terminal", "syslog", "dossier-log"]
    filenames = ["*.log"]

    tokens = {
        "root": [
            # ISO-like timestamps (e.g., 2035-10-22 08:35:00)
            (r"\b\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b", Comment.Special),
            # Session or stream delimiters (e.g., // BEGIN TERMINAL SESSION //)
            (r"//[^/\n]+//", Comment.Preproc),
            # Severe / Alert log levels
            (
                words(("CRITICAL", "FATAL", "ERROR", "DENIED", "REJECTED"), suffix=r"\b"),
                Generic.Error,
            ),
            # Warning log levels
            (words(("WARN", "WARNING", "ALERT"), suffix=r"\b"), Generic.Deleted),
            # Info / Debug / Status levels
            (words(("INFO", "ACTIVE", "CONFIRMED"), suffix=r"\b"), Keyword.Constant),
            (words(("DEBUG", "TRACE"), suffix=r"\b"), Comment.Single),
            # Interactive CLI & Agent prefixes
            (
                r"^(COMMAND|RESPONSE|RESULT|ESTIMATED DEPLETION|ANALYSIS|STATUS|NOTE)"
                r"(?=\s*\(?@?[^:\n]*\)?:)",
                Keyword.Declaration,
            ),
            (r"(@[A-Za-z0-9_\-]+)", Name.Decorator),
            (r"(\[[A-Z0-9_\-]+\])", Name.Tag),
            # Subsystem identifiers like BATTLE-SCRIBE_v4.2: or LOGI-MIND_CORE:
            (r"([A-Z][A-Z0-9_\.\-]+)(?=:)", Name.Namespace),
            # Pipe separators
            (r"\|", Operator),
            # Currency, percentages, and numbers
            (r"\$\d+(?:,\d{3})*(?:\.\d+)?(?:\s*[A-Z]{3})?", Number.Float),
            (r"[+-]?\d+(?:,\d{3})*(?:\.\d+)?%", Number.Float),
            (r"\b\d+(?:\.\d+)?\b", Number.Integer),
            # Quoted strings
            (r'"[^"\n]*"', String.Double),
            # Fallback text
            (r"[^\s|\"$@\[]+|\s+", Text),
        ]
    }
