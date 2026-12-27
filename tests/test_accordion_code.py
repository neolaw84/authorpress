"""Tests for whole-code and in-code accordion folding (comment-prefixed and bare markers)."""

from __future__ import annotations

import pytest
from bs4 import BeautifulSoup

from authorpress.markdown import AccordionSyntaxError, MarkdownEngine


def test_whole_code_block_accordion() -> None:
    md = """
```python {title="solver.py" accordion="Show full solver" open=false linenos=true hl_lines="2"}
import math

def solve(x: float) -> float:
    return math.sqrt(x)
```
"""
    doc = MarkdownEngine().render(md)
    soup = BeautifulSoup(doc.html, "html.parser")

    acc = soup.find("details", class_="ap-accordion--code")
    assert acc is not None
    assert acc.get("open") is None
    assert "Show full solver" in acc.find("summary").get_text()

    codeblock = acc.find("div", class_="ap-codeblock")
    assert "has-linenos" in codeblock["class"]
    lines = codeblock.find_all("span", class_="ap-code-line")
    assert len(lines) == 4
    assert "is-highlighted" in lines[1]["class"]


def test_in_code_accordion_python_and_clean_copy_raw() -> None:
    md = """
```python {title="calibration.py" linenos=true}
def run(temp: float) -> float:
    # >>> accordion: Empirical constants {badge="TABLES"}
    ALPHA = 0.0412
    BETA = 1.8830
    # <<< accordion
    return temp * ALPHA + BETA
```
"""
    doc = MarkdownEngine().render(md)
    soup = BeautifulSoup(doc.html, "html.parser")

    fold = soup.find("details", class_="ap-code-fold")
    assert fold is not None
    assert "Empirical constants" in fold.find("summary").get_text()
    assert "2 lines" in fold.find("span", class_="ap-code-fold__meta").get_text()
    assert fold.find("span", class_="ap-accordion__badge").get_text() == "TABLES"

    # Line numbers remain continuous across the fold (1, [2, 3], 4)
    all_lines = soup.find_all("span", class_="ap-code-line")
    assert [int(ln["data-line"]) for ln in all_lines] == [1, 2, 3, 4]

    # Clean copy payload excludes marker lines
    raw_tpl = soup.find("template", class_="ap-code-raw")
    raw_text = raw_tpl.get_text()
    assert ">>> accordion" not in raw_text
    assert "<<< accordion" not in raw_text
    assert "ALPHA = 0.0412" in raw_text
    assert "return temp * ALPHA + BETA" in raw_text


def test_in_code_bare_markers_in_terminal_block() -> None:
    md = """
```terminal {title="NODE 44-ALPHA // @Agent_Alpha"}
COMMAND: @Agent_Alpha Run supply projection.
RESPONSE (@Agent_Alpha): RUNNING SUPPLY PROJECTION ...
>>> accordion: Thinking Process: Logistical Attrition Model {badge="AGENT_THOUGHT_TRACE" open=false}
Modeling replenishment cycle for Cold-Chain Coolant...
Critical Variable: Refill lead time is 18 days.
Current Burn Rate: 5,000 units/day.
<<< accordion
RESULT: CRITICAL SHORTAGE IMMINENT
```
"""
    doc = MarkdownEngine().render(md)
    soup = BeautifulSoup(doc.html, "html.parser")

    fold = soup.find("details", class_="ap-code-fold")
    assert fold is not None
    assert "Thinking Process: Logistical Attrition Model" in fold.find("summary").get_text()
    assert "3 lines" in fold.find("span", class_="ap-code-fold__meta").get_text()

    raw_text = soup.find("template", class_="ap-code-raw").get_text()
    assert ">>> accordion" not in raw_text
    assert "Modeling replenishment cycle" in raw_text
    assert "RESULT: CRITICAL SHORTAGE IMMINENT" in raw_text


def test_in_code_nested_folds_and_multiline_comment_prefixes() -> None:
    md = """
```javascript
function init() {
  // >>> accordion: Outer setup {open=true}
  const a = 1;
  /* >>> accordion: Inner helper */
  const b = 2;
  /* <<< accordion */
  // <<< accordion
  return a + b;
}
```
"""
    doc = MarkdownEngine().render(md)
    soup = BeautifulSoup(doc.html, "html.parser")
    outer = soup.find("details", class_="ap-code-fold")
    assert outer is not None and outer.has_attr("open")
    inner = outer.find("details", class_="ap-code-fold")
    assert inner is not None
    assert "1 line" in inner.find("span", class_="ap-code-fold__meta").get_text()


def test_in_code_multiline_string_state_preserved_across_fold() -> None:
    md = '''
```python
HEADER = """line one
# >>> accordion: Middle of docstring
line two inside docstring
line three inside docstring
# <<< accordion
line four closing"""
AFTER = 42
```
'''
    doc = MarkdownEngine().render(md)
    soup = BeautifulSoup(doc.html, "html.parser")
    fold = soup.find("details", class_="ap-code-fold")
    assert fold is not None
    # Lines inside the fold are still lexed as string tokens (.s or .sa/.sd), not identifiers!
    fold_lines = fold.find_all("span", class_="ap-code-line")
    assert len(fold_lines) == 2
    for fl in fold_lines:
        spans = fl.find("span", class_="ap-code-text").find_all("span")
        assert spans, "Expected highlighted token span inside multiline string fold"
        assert all(s["class"][0].startswith("s") for s in spans)


def test_in_code_fold_errors_on_unclosed_or_stray_end() -> None:
    unclosed = "```python\n# >>> accordion: Oops\nx = 1\n```\n"
    with pytest.raises(AccordionSyntaxError, match="Unclosed code accordion 'Oops'"):
        MarkdownEngine().render(unclosed)

    stray_end = "```python\nx = 1\n# <<< accordion\n```\n"
    with pytest.raises(AccordionSyntaxError, match="Unexpected closing '<<< accordion'"):
        MarkdownEngine().render(stray_end)
