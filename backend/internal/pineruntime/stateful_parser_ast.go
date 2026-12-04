package pineruntime

import (
	"fmt"
	"strings"
	"unicode"
)

// The stateful parser intentionally lives beside the vector evaluator.  Pine
// scripts which only calculate series continue through the vector path; this
// parser supplies an AST for the smaller class of scripts whose meaning
// depends on ordered, per-bar mutation (arrays, UDTs and drawing handles).

type statefulProgram struct {
	types         map[string]*statefulType
	functions     map[string]*statefulFunction
	methods       map[string]*statefulFunction
	statements    []statefulStmt
	usesState     bool
	maxBoxes      int
	maxLines      int
	maxLabels     int
	parseWarnings []RuntimeError
}

type statefulType struct {
	name   string
	fields []statefulField
}

type statefulField struct {
	name       string
	defaultExp statefulExpr
	line       int
}

type statefulFunction struct {
	name       string
	parameters []string
	body       []statefulStmt
	inline     statefulExpr
	receiver   string
	line       int
}

type statefulStmt interface {
	statefulStatement()
	lineNumber() int
}

type statefulAssignStmt struct {
	line       int
	targets    []string
	op         string
	expression statefulExpr
	persistent bool
}

func (*statefulAssignStmt) statefulStatement() {}
func (s *statefulAssignStmt) lineNumber() int  { return s.line }

type statefulExprStmt struct {
	line       int
	expression statefulExpr
}

func (*statefulExprStmt) statefulStatement() {}
func (s *statefulExprStmt) lineNumber() int  { return s.line }

type statefulIfBranch struct {
	condition statefulExpr
	body      []statefulStmt
}

type statefulIfStmt struct {
	line     int
	branches []statefulIfBranch
	other    []statefulStmt
}

func (*statefulIfStmt) statefulStatement() {}
func (s *statefulIfStmt) lineNumber() int  { return s.line }

type statefulForStmt struct {
	line     int
	variable string
	from     statefulExpr
	to       statefulExpr
	step     statefulExpr
	in       statefulExpr
	body     []statefulStmt
}

func (*statefulForStmt) statefulStatement() {}
func (s *statefulForStmt) lineNumber() int  { return s.line }

type statefulWhileStmt struct {
	line      int
	condition statefulExpr
	body      []statefulStmt
}

func (*statefulWhileStmt) statefulStatement() {}
func (s *statefulWhileStmt) lineNumber() int  { return s.line }

type statefulControlStmt struct {
	line int
	kind string
}

func (*statefulControlStmt) statefulStatement() {}
func (s *statefulControlStmt) lineNumber() int  { return s.line }

type statefulNoopStmt struct{ line int }

func (*statefulNoopStmt) statefulStatement() {}
func (s *statefulNoopStmt) lineNumber() int  { return s.line }

type statefulLogicalLine struct {
	line   int
	indent int
	text   string
}

func statefulLogicalSourceLines(source string) ([]statefulLogicalLine, error) {
	physical := sourceLines(normalizeSource(source))
	out := []statefulLogicalLine{}
	for index := 0; index < len(physical); index++ {
		line := physical[index]
		if strings.TrimSpace(line.text) == "" {
			continue
		}
		text := strings.TrimSpace(line.text)
		// Pine permits a statement to continue on an indented line when the
		// indentation is not a multiple of four spaces.  Four-space (or tab)
		// indentation starts a local block, while two-space indentation is a
		// wrapped expression.  The old scanner only recognized `:` prefixes,
		// which rejected valid scripts that wrap string concatenations as:
		//
		//   title = "first"
		//     + "second"
		//
		// Keep the first line's indentation as the block boundary while we
		// consume wrapped lines.  Delimiter-balanced calls are joined regardless
		// of indentation, as Pine allows arbitrary formatting inside parentheses.
		baseIndent := line.indent
		for index+1 < len(physical) {
			balance := statefulDelimiterBalance(text)
			nextLine := physical[index+1]
			next := strings.TrimSpace(nextLine.text)
			if next == "" {
				if balance > 0 {
					index++
					continue
				}
				break
			}
			wrapped := strings.HasPrefix(next, ":") ||
				(nextLine.indent > baseIndent && nextLine.indent%4 != 0)
			if balance <= 0 && !wrapped {
				break
			}
			index++
			text += " " + next
		}
		balance := statefulDelimiterBalance(text)
		if balance != 0 {
			return nil, fmt.Errorf("line %d: unbalanced expression", line.number)
		}
		out = append(out, statefulLogicalLine{line: line.number, indent: line.indent, text: text})
	}
	return out, nil
}

func statefulDelimiterBalance(text string) int {
	balance := 0
	var quote rune
	escaped := false
	for _, char := range text {
		if escaped {
			escaped = false
			continue
		}
		if char == '\\' {
			escaped = true
			continue
		}
		if char == '\'' || char == '"' {
			if quote == char {
				quote = 0
			} else if quote == 0 {
				quote = char
			}
			continue
		}
		if quote != 0 {
			continue
		}
		switch char {
		case '(', '[':
			balance++
		case ')', ']':
			balance--
		}
	}
	return balance
}

func statefulTopLevelAssignment(text string) int {
	index, operator := statefulAssignmentOperator(text)
	if operator == "=" {
		return index
	}
	return -1
}

func statefulAssignmentOperator(text string) (int, string) {
	depth := 0
	var quote byte
	for index := 0; index < len(text); index++ {
		char := text[index]
		if quote != 0 {
			if char == quote && (index == 0 || text[index-1] != '\\') {
				quote = 0
			}
			continue
		}
		if char == '\'' || char == '"' {
			quote = char
			continue
		}
		switch char {
		case '(', '[':
			depth++
		case ')', ']':
			depth--
		}
		if depth != 0 {
			continue
		}
		if index+1 < len(text) {
			candidate := text[index : index+2]
			if candidate == ":=" || candidate == "+=" || candidate == "-=" || candidate == "*=" || candidate == "/=" || candidate == "%=" {
				return index, candidate
			}
		}
		if char == '=' {
			previous, next := byte(0), byte(0)
			if index > 0 {
				previous = text[index-1]
			}
			if index+1 < len(text) {
				next = text[index+1]
			}
			if previous != '=' && previous != '!' && previous != '<' && previous != '>' && next != '=' {
				return index, "="
			}
		}
	}
	return -1, ""
}

func statefulTopLevelWord(text, word string) int {
	depth := 0
	var quote byte
	for index := 0; index+len(word) <= len(text); index++ {
		char := text[index]
		if quote != 0 {
			if char == quote && (index == 0 || text[index-1] != '\\') {
				quote = 0
			}
			continue
		}
		if char == '\'' || char == '"' {
			quote = char
			continue
		}
		if char == '(' || char == '[' {
			depth++
			continue
		}
		if char == ')' || char == ']' {
			depth--
			continue
		}
		if depth == 0 && strings.HasPrefix(text[index:], word) {
			beforeOK := index == 0 || unicode.IsSpace(rune(text[index-1]))
			after := index + len(word)
			afterOK := after == len(text) || unicode.IsSpace(rune(text[after]))
			if beforeOK && afterOK {
				return index
			}
		}
	}
	return -1
}

// Expression AST and Pratt-style recursive descent parser.

type statefulExpr interface{ statefulExpression() }

type statefulLiteralExpr struct{ value statefulValue }

func (*statefulLiteralExpr) statefulExpression() {}

type statefulIdentifierExpr struct{ name string }

func (*statefulIdentifierExpr) statefulExpression() {}

type statefulUnaryExpr struct {
	operator string
	value    statefulExpr
}

func (*statefulUnaryExpr) statefulExpression() {}

type statefulBinaryExpr struct {
	operator    string
	left, right statefulExpr
}

func (*statefulBinaryExpr) statefulExpression() {}

type statefulTernaryExpr struct{ condition, whenTrue, whenFalse statefulExpr }

func (*statefulTernaryExpr) statefulExpression() {}

type statefulFieldExpr struct {
	receiver statefulExpr
	name     string
}

func (*statefulFieldExpr) statefulExpression() {}

type statefulIndexExpr struct{ receiver, index statefulExpr }

func (*statefulIndexExpr) statefulExpression() {}

type statefulTupleExpr struct{ values []statefulExpr }

func (*statefulTupleExpr) statefulExpression() {}

type statefulCallArgument struct {
	name       string
	expression statefulExpr
}
type statefulCallExpr struct {
	callee    statefulExpr
	generic   string
	arguments []statefulCallArgument
}

func (*statefulCallExpr) statefulExpression() {}

type statefulTokenKind int

const (
	statefulTokenEOF statefulTokenKind = iota
	statefulTokenNumber
	statefulTokenString
	statefulTokenColor
	statefulTokenIdentifier
	statefulTokenOperator
	statefulTokenLeftParen
	statefulTokenRightParen
	statefulTokenLeftBracket
	statefulTokenRightBracket
	statefulTokenComma
	statefulTokenDot
	statefulTokenQuestion
	statefulTokenColon
	statefulTokenEquals
)

type statefulToken struct {
	kind statefulTokenKind
	text string
}

func statefulExpressionContainsState(expression statefulExpr) bool {
	switch value := expression.(type) {
	case *statefulCallExpr:
		name := statefulExpressionName(value.callee)
		if strings.HasPrefix(name, "array.new") || name == "array.from" ||
			name == "map.new" || name == "matrix.new" ||
			name == "request.security" || name == "box.new" ||
			name == "line.new" || name == "label.new" || name == "table.new" ||
			name == "plotshape" || name == "plotchar" || name == "plotarrow" {
			return true
		}
		for _, argument := range value.arguments {
			if statefulExpressionContainsState(argument.expression) {
				return true
			}
		}
	case *statefulFieldExpr:
		return statefulExpressionContainsState(value.receiver)
	case *statefulIndexExpr:
		return statefulExpressionContainsState(value.receiver) || statefulExpressionContainsState(value.index)
	case *statefulUnaryExpr:
		return statefulExpressionContainsState(value.value)
	case *statefulBinaryExpr:
		return statefulExpressionContainsState(value.left) || statefulExpressionContainsState(value.right)
	case *statefulTernaryExpr:
		return statefulExpressionContainsState(value.condition) || statefulExpressionContainsState(value.whenTrue) || statefulExpressionContainsState(value.whenFalse)
	case *statefulTupleExpr:
		return true
	}
	return false
}

func statefulExpressionName(expression statefulExpr) string {
	switch value := expression.(type) {
	case *statefulIdentifierExpr:
		return value.name
	case *statefulFieldExpr:
		prefix := statefulExpressionName(value.receiver)
		if prefix == "" {
			return value.name
		}
		return prefix + "." + value.name
	default:
		return ""
	}
}
