package pineruntime

import (
	"fmt"
	"strings"
	"unicode"
)

func parseStatefulExpression(text string) (statefulExpr, error) {
	tokens, err := tokenizeStatefulExpression(text)
	if err != nil {
		return nil, err
	}
	parser := &statefulExpressionParser{tokens: tokens}
	expression, err := parser.parseTernary()
	if err != nil {
		return nil, err
	}
	if parser.peek().kind != statefulTokenEOF {
		return nil, fmt.Errorf("unexpected expression tail %q", parser.peek().text)
	}
	return expression, nil
}

func tokenizeStatefulExpression(text string) ([]statefulToken, error) {
	tokens := []statefulToken{}
	for index := 0; index < len(text); {
		char := text[index]
		if unicode.IsSpace(rune(char)) {
			index++
			continue
		}
		if char == '\'' || char == '"' {
			quote := char
			start := index + 1
			index++
			escaped := false
			for index < len(text) {
				if escaped {
					escaped = false
					index++
					continue
				}
				if text[index] == '\\' {
					escaped = true
					index++
					continue
				}
				if text[index] == quote {
					break
				}
				index++
			}
			if index >= len(text) {
				return nil, fmt.Errorf("unterminated string")
			}
			tokens = append(tokens, statefulToken{
				kind: statefulTokenString,
				text: decodePineStringLiteral(text[start:index]),
			})
			index++
			continue
		}
		if char == '#' {
			literal, next, ok := scanPineColorLiteral(text, index)
			if !ok {
				return nil, fmt.Errorf("invalid color literal %q", literal)
			}
			tokens = append(tokens, statefulToken{kind: statefulTokenColor, text: literal})
			index = next
			continue
		}
		if (char >= '0' && char <= '9') || (char == '.' && index+1 < len(text) && text[index+1] >= '0' && text[index+1] <= '9') {
			start := index
			index++
			for index < len(text) && ((text[index] >= '0' && text[index] <= '9') || text[index] == '.') {
				index++
			}
			tokens = append(tokens, statefulToken{kind: statefulTokenNumber, text: text[start:index]})
			continue
		}
		if unicode.IsLetter(rune(char)) || char == '_' {
			start := index
			index++
			for index < len(text) && (unicode.IsLetter(rune(text[index])) || unicode.IsDigit(rune(text[index])) || text[index] == '_') {
				index++
			}
			tokens = append(tokens, statefulToken{kind: statefulTokenIdentifier, text: text[start:index]})
			continue
		}
		if index+1 < len(text) {
			pair := text[index : index+2]
			if pair == "==" || pair == "!=" || pair == ">=" || pair == "<=" {
				tokens = append(tokens, statefulToken{kind: statefulTokenOperator, text: pair})
				index += 2
				continue
			}
		}
		switch char {
		case '+', '-', '*', '/', '%', '<', '>':
			tokens = append(tokens, statefulToken{kind: statefulTokenOperator, text: string(char)})
		case '(':
			tokens = append(tokens, statefulToken{kind: statefulTokenLeftParen, text: "("})
		case ')':
			tokens = append(tokens, statefulToken{kind: statefulTokenRightParen, text: ")"})
		case '[':
			tokens = append(tokens, statefulToken{kind: statefulTokenLeftBracket, text: "["})
		case ']':
			tokens = append(tokens, statefulToken{kind: statefulTokenRightBracket, text: "]"})
		case ',':
			tokens = append(tokens, statefulToken{kind: statefulTokenComma, text: ","})
		case '.':
			tokens = append(tokens, statefulToken{kind: statefulTokenDot, text: "."})
		case '?':
			tokens = append(tokens, statefulToken{kind: statefulTokenQuestion, text: "?"})
		case ':':
			tokens = append(tokens, statefulToken{kind: statefulTokenColon, text: ":"})
		case '=':
			tokens = append(tokens, statefulToken{kind: statefulTokenEquals, text: "="})
		default:
			return nil, fmt.Errorf("unsupported token %q", char)
		}
		index++
	}
	tokens = append(tokens, statefulToken{kind: statefulTokenEOF})
	return tokens, nil
}

// decodePineStringLiteral converts the escape sequences Pine accepts in a
// quoted string into their runtime characters.  Keeping this in the lexer is
// important: string values participate in concatenation, UDT fields, and
// drawing labels, so decoding later would make history/state snapshots differ
// from Pine's bar-by-bar values.  Unknown escapes retain their backslash to
// avoid silently changing user text.
func decodePineStringLiteral(raw string) string {
	if !strings.Contains(raw, "\\") {
		return raw
	}
	var builder strings.Builder
	builder.Grow(len(raw))
	for index := 0; index < len(raw); index++ {
		if raw[index] != '\\' {
			builder.WriteByte(raw[index])
			continue
		}
		if index+1 >= len(raw) {
			builder.WriteByte('\\')
			continue
		}
		index++
		switch raw[index] {
		case 'n':
			builder.WriteByte('\n')
		case 'r':
			builder.WriteByte('\r')
		case 't':
			builder.WriteByte('\t')
		case '\\':
			builder.WriteByte('\\')
		case '"':
			builder.WriteByte('"')
		case '\'':
			builder.WriteByte('\'')
		default:
			builder.WriteByte('\\')
			builder.WriteByte(raw[index])
		}
	}
	return builder.String()
}

type statefulExpressionParser struct {
	tokens []statefulToken
	index  int
}

func (p *statefulExpressionParser) peek() statefulToken { return p.tokens[p.index] }
func (p *statefulExpressionParser) next() statefulToken {
	token := p.tokens[p.index]
	p.index++
	return token
}

func (p *statefulExpressionParser) parseTernary() (statefulExpr, error) {
	condition, err := p.parseLogicalOr()
	if err != nil || p.peek().kind != statefulTokenQuestion {
		return condition, err
	}
	p.next()
	whenTrue, err := p.parseTernary()
	if err != nil {
		return nil, err
	}
	if p.next().kind != statefulTokenColon {
		return nil, fmt.Errorf("conditional expression missing ':'")
	}
	whenFalse, err := p.parseTernary()
	if err != nil {
		return nil, err
	}
	return &statefulTernaryExpr{condition: condition, whenTrue: whenTrue, whenFalse: whenFalse}, nil
}

func (p *statefulExpressionParser) parseLogicalOr() (statefulExpr, error) {
	return p.parseBinary(func() (statefulExpr, error) { return p.parseLogicalAnd() }, map[string]bool{"or": true})
}
func (p *statefulExpressionParser) parseLogicalAnd() (statefulExpr, error) {
	return p.parseBinary(func() (statefulExpr, error) { return p.parseComparison() }, map[string]bool{"and": true})
}
func (p *statefulExpressionParser) parseComparison() (statefulExpr, error) {
	return p.parseBinary(func() (statefulExpr, error) { return p.parseAdditive() }, map[string]bool{"==": true, "!=": true, ">": true, ">=": true, "<": true, "<=": true})
}
func (p *statefulExpressionParser) parseAdditive() (statefulExpr, error) {
	return p.parseBinary(func() (statefulExpr, error) { return p.parseMultiplicative() }, map[string]bool{"+": true, "-": true})
}
func (p *statefulExpressionParser) parseMultiplicative() (statefulExpr, error) {
	return p.parseBinary(func() (statefulExpr, error) { return p.parseUnary() }, map[string]bool{"*": true, "/": true, "%": true})
}

func (p *statefulExpressionParser) parseBinary(next func() (statefulExpr, error), operators map[string]bool) (statefulExpr, error) {
	left, err := next()
	if err != nil {
		return nil, err
	}
	for {
		token := p.peek()
		op := token.text
		if token.kind == statefulTokenIdentifier && (op == "and" || op == "or") {
			// accepted below
		} else if token.kind != statefulTokenOperator {
			break
		}
		if !operators[op] {
			break
		}
		p.next()
		right, err := next()
		if err != nil {
			return nil, err
		}
		left = &statefulBinaryExpr{operator: op, left: left, right: right}
	}
	return left, nil
}

func (p *statefulExpressionParser) parseUnary() (statefulExpr, error) {
	token := p.peek()
	if (token.kind == statefulTokenIdentifier && token.text == "not") ||
		(token.kind == statefulTokenOperator && (token.text == "-" || token.text == "+")) {
		p.next()
		value, err := p.parseUnary()
		if err != nil {
			return nil, err
		}
		return &statefulUnaryExpr{operator: token.text, value: value}, nil
	}
	return p.parsePrimary()
}

func (p *statefulExpressionParser) parsePrimary() (statefulExpr, error) {
	token := p.next()
	var expression statefulExpr
	switch token.kind {
	case statefulTokenNumber:
		value, ok := parseNumberLiteral(token.text)
		if !ok {
			return nil, fmt.Errorf("invalid number %q", token.text)
		}
		expression = &statefulLiteralExpr{value: statefulNumber(value)}
	case statefulTokenString:
		expression = &statefulLiteralExpr{value: statefulString(token.text)}
	case statefulTokenColor:
		expression = &statefulLiteralExpr{value: statefulColor(token.text)}
	case statefulTokenIdentifier:
		expression = &statefulIdentifierExpr{name: token.text}
	case statefulTokenLeftParen:
		value, err := p.parseTernary()
		if err != nil {
			return nil, err
		}
		if p.next().kind != statefulTokenRightParen {
			return nil, fmt.Errorf("unclosed parenthesized expression")
		}
		expression = value
	case statefulTokenLeftBracket:
		values := []statefulExpr{}
		if p.peek().kind != statefulTokenRightBracket {
			for {
				value, err := p.parseTernary()
				if err != nil {
					return nil, err
				}
				values = append(values, value)
				if p.peek().kind != statefulTokenComma {
					break
				}
				p.next()
			}
		}
		if p.next().kind != statefulTokenRightBracket {
			return nil, fmt.Errorf("unclosed tuple")
		}
		expression = &statefulTupleExpr{values: values}
	default:
		return nil, fmt.Errorf("expected expression, got %q", token.text)
	}
	return p.parsePostfix(expression)
}

func (p *statefulExpressionParser) parsePostfix(expression statefulExpr) (statefulExpr, error) {
	for {
		switch p.peek().kind {
		case statefulTokenDot:
			p.next()
			name := p.next()
			if name.kind != statefulTokenIdentifier {
				return nil, fmt.Errorf("field name expected")
			}
			expression = &statefulFieldExpr{receiver: expression, name: name.text}
		case statefulTokenLeftBracket:
			p.next()
			index, err := p.parseTernary()
			if err != nil {
				return nil, err
			}
			if p.next().kind != statefulTokenRightBracket {
				return nil, fmt.Errorf("unclosed index")
			}
			expression = &statefulIndexExpr{receiver: expression, index: index}
		case statefulTokenOperator:
			if p.peek().text != "<" {
				return expression, nil
			}
			end := p.index + 1
			expectIdentifier := true
			for end < len(p.tokens) && p.tokens[end].text != ">" {
				if expectIdentifier && p.tokens[end].kind != statefulTokenIdentifier {
					return expression, nil
				}
				if !expectIdentifier && p.tokens[end].kind != statefulTokenComma {
					return expression, nil
				}
				expectIdentifier = !expectIdentifier
				end++
			}
			if end >= len(p.tokens) || expectIdentifier ||
				end+1 >= len(p.tokens) || p.tokens[end+1].kind != statefulTokenLeftParen {
				return expression, nil
			}
			// Pine's collection.new<T>() and map.new<K,V>() generic annotations.
			// Comparisons are
			// consumed at the comparison-precedence level, so '<' here can
			// only follow a callable expression.
			p.next()
			generics := []string{}
			for {
				generic := p.next()
				if generic.kind != statefulTokenIdentifier {
					return nil, fmt.Errorf("invalid generic call")
				}
				generics = append(generics, generic.text)
				if p.peek().text == ">" {
					p.next()
					break
				}
				if p.peek().kind != statefulTokenComma {
					return nil, fmt.Errorf("invalid generic call")
				}
				p.next()
			}
			if p.peek().kind != statefulTokenLeftParen {
				return nil, fmt.Errorf("generic annotation must precede a call")
			}
			call, err := p.parseCall(expression)
			if err != nil {
				return nil, err
			}
			call.generic = strings.Join(generics, ",")
			expression = call
		case statefulTokenLeftParen:
			call, err := p.parseCall(expression)
			if err != nil {
				return nil, err
			}
			expression = call
		default:
			return expression, nil
		}
	}
}

func (p *statefulExpressionParser) parseCall(callee statefulExpr) (*statefulCallExpr, error) {
	p.next()
	call := &statefulCallExpr{callee: callee}
	if p.peek().kind != statefulTokenRightParen {
		for {
			argument := statefulCallArgument{}
			if p.peek().kind == statefulTokenIdentifier && p.index+1 < len(p.tokens) && p.tokens[p.index+1].kind == statefulTokenEquals {
				argument.name = p.next().text
				p.next()
			}
			expression, err := p.parseTernary()
			if err != nil {
				return nil, err
			}
			argument.expression = expression
			call.arguments = append(call.arguments, argument)
			if p.peek().kind != statefulTokenComma {
				break
			}
			p.next()
		}
	}
	if p.next().kind != statefulTokenRightParen {
		return nil, fmt.Errorf("unclosed function call")
	}
	return call, nil
}
