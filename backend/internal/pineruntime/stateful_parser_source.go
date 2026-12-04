package pineruntime

import (
	"fmt"
	"regexp"
	"strings"
)

func parseStatefulProgram(source string) (*statefulProgram, error) {
	program := &statefulProgram{
		types:     map[string]*statefulType{},
		functions: map[string]*statefulFunction{},
		methods:   map[string]*statefulFunction{},
		maxBoxes:  50,
		maxLines:  50,
		maxLabels: 50,
	}
	lines, err := statefulLogicalSourceLines(source)
	if err != nil {
		return nil, err
	}
	parser := &statefulSourceParser{program: program, lines: lines}
	statements, err := parser.parseBlock(0, -1)
	if err != nil {
		return nil, err
	}
	program.statements = statements
	return program, nil
}

type statefulSourceParser struct {
	program *statefulProgram
	lines   []statefulLogicalLine
}

func (p *statefulSourceParser) parseBlock(start int, parentIndent int) ([]statefulStmt, error) {
	statements := []statefulStmt{}
	for index := start; index < len(p.lines); {
		line := p.lines[index]
		if line.indent <= parentIndent {
			break
		}
		text := strings.TrimSpace(line.text)
		if text == "" {
			index++
			continue
		}
		if strings.HasPrefix(text, "type ") {
			next, err := p.parseType(index)
			if err != nil {
				return nil, err
			}
			index = next
			continue
		}
		if fn, ok, err := p.parseFunction(index); ok || err != nil {
			if err != nil {
				return nil, err
			}
			if fn.receiver != "" {
				p.program.methods[fn.name] = fn
			} else {
				p.program.functions[fn.name] = fn
			}
			index = p.functionEnd(index)
			continue
		}
		if strings.HasPrefix(text, "indicator(") || strings.HasPrefix(text, "study(") || strings.HasPrefix(text, "strategy(") {
			p.readObjectLimits(text)
			index++
			continue
		}
		if strings.HasPrefix(text, "if ") || text == "if" || strings.HasPrefix(text, "if(") {
			stmt, next, err := p.parseIf(index)
			if err != nil {
				return nil, err
			}
			statements = append(statements, stmt)
			index = next
			continue
		}
		if strings.HasPrefix(text, "for ") {
			stmt, next, err := p.parseFor(index)
			if err != nil {
				return nil, err
			}
			statements = append(statements, stmt)
			index = next
			continue
		}
		if strings.HasPrefix(text, "while ") {
			stmt, next, err := p.parseWhile(index)
			if err != nil {
				return nil, err
			}
			statements = append(statements, stmt)
			index = next
			continue
		}
		if text == "break" || text == "continue" {
			statements = append(statements, &statefulControlStmt{line: line.line, kind: text})
			index++
			continue
		}
		if strings.HasPrefix(text, "else") {
			break
		}
		parsed, err := p.parseSimple(line)
		if err != nil {
			return nil, err
		}
		statements = append(statements, parsed...)
		index++
	}
	return statements, nil
}

func (p *statefulSourceParser) parseType(index int) (int, error) {
	line := p.lines[index]
	name := strings.TrimSpace(strings.TrimPrefix(line.text, "type "))
	if !statefulIdentifierPattern.MatchString(name) {
		return index + 1, fmt.Errorf("line %d: invalid type declaration", line.line)
	}
	typeDef := &statefulType{name: name}
	index++
	for index < len(p.lines) && p.lines[index].indent > line.indent {
		fieldLine := p.lines[index]
		parts := strings.Fields(fieldLine.text)
		if len(parts) < 2 {
			return index, fmt.Errorf("line %d: invalid field declaration", fieldLine.line)
		}
		fieldText := strings.TrimSpace(strings.TrimPrefix(fieldLine.text, parts[0]))
		name, defaultText := fieldText, ""
		if equals := statefulTopLevelAssignment(fieldText); equals >= 0 {
			name = strings.TrimSpace(fieldText[:equals])
			defaultText = strings.TrimSpace(fieldText[equals+1:])
		}
		field := statefulField{name: name, line: fieldLine.line}
		if defaultText != "" {
			expression, err := parseStatefulExpression(defaultText)
			if err != nil {
				return index, fmt.Errorf("line %d: %w", fieldLine.line, err)
			}
			field.defaultExp = expression
		}
		typeDef.fields = append(typeDef.fields, field)
		index++
	}
	p.program.types[name] = typeDef
	p.program.usesState = true
	return index, nil
}

var statefulFunctionPattern = regexp.MustCompile(`^(method\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)\s*=>\s*(.*)$`)
var statefulIdentifierPattern = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)

func (p *statefulSourceParser) parseFunction(index int) (*statefulFunction, bool, error) {
	line := p.lines[index]
	match := statefulFunctionPattern.FindStringSubmatch(line.text)
	if len(match) == 0 {
		return nil, false, nil
	}
	fn := &statefulFunction{name: match[2], line: line.line}
	parameterParts := splitTopLevel(match[3])
	for parameterIndex, raw := range parameterParts {
		words := strings.Fields(strings.TrimSpace(raw))
		if len(words) == 0 {
			continue
		}
		name := strings.TrimSpace(words[len(words)-1])
		if equals := strings.Index(name, "="); equals >= 0 {
			name = name[:equals]
		}
		fn.parameters = append(fn.parameters, name)
		if match[1] != "" && parameterIndex == 0 {
			fn.receiver = name
		}
	}
	if inline := strings.TrimSpace(match[4]); inline != "" {
		expression, err := parseStatefulExpression(inline)
		if err != nil {
			return nil, true, fmt.Errorf("line %d: %w", line.line, err)
		}
		fn.inline = expression
		return fn, true, nil
	}
	body, err := p.parseBlock(index+1, line.indent)
	if err != nil {
		return nil, true, err
	}
	if len(body) == 0 {
		return nil, true, fmt.Errorf("line %d: function body is empty", line.line)
	}
	fn.body = body
	return fn, true, nil
}

func (p *statefulSourceParser) functionEnd(index int) int {
	line := p.lines[index]
	index++
	for index < len(p.lines) && p.lines[index].indent > line.indent {
		index++
	}
	return index
}

func (p *statefulSourceParser) parseIf(index int) (*statefulIfStmt, int, error) {
	first := p.lines[index]
	stmt := &statefulIfStmt{line: first.line}
	for {
		line := p.lines[index]
		text := strings.TrimSpace(line.text)
		conditionText := ""
		switch {
		case strings.HasPrefix(text, "else if "):
			conditionText = strings.TrimSpace(strings.TrimPrefix(text, "else if"))
		case strings.HasPrefix(text, "if"):
			conditionText = strings.TrimSpace(strings.TrimPrefix(text, "if"))
		default:
			return nil, index, fmt.Errorf("line %d: invalid if branch", line.line)
		}
		condition, err := parseStatefulExpression(conditionText)
		if err != nil {
			return nil, index, fmt.Errorf("line %d: %w", line.line, err)
		}
		body, err := p.parseBlock(index+1, line.indent)
		if err != nil {
			return nil, index, err
		}
		stmt.branches = append(stmt.branches, statefulIfBranch{condition: condition, body: body})
		index = statefulBlockEnd(p.lines, index+1, line.indent)
		if index >= len(p.lines) || p.lines[index].indent != first.indent {
			break
		}
		next := strings.TrimSpace(p.lines[index].text)
		if strings.HasPrefix(next, "else if ") {
			continue
		}
		if next == "else" {
			other, err := p.parseBlock(index+1, p.lines[index].indent)
			if err != nil {
				return nil, index, err
			}
			stmt.other = other
			index = statefulBlockEnd(p.lines, index+1, p.lines[index].indent)
		}
		break
	}
	return stmt, index, nil
}

func (p *statefulSourceParser) parseFor(index int) (*statefulForStmt, int, error) {
	line := p.lines[index]
	header := strings.TrimSpace(strings.TrimPrefix(line.text, "for"))
	stmt := &statefulForStmt{line: line.line}
	if inAt := strings.Index(header, " in "); inAt >= 0 {
		stmt.variable = strings.TrimSpace(header[:inAt])
		expression, err := parseStatefulExpression(strings.TrimSpace(header[inAt+4:]))
		if err != nil {
			return nil, index, fmt.Errorf("line %d: %w", line.line, err)
		}
		stmt.in = expression
		p.program.usesState = true
	} else {
		equals := statefulTopLevelAssignment(header)
		if equals < 0 {
			return nil, index, fmt.Errorf("line %d: invalid for loop", line.line)
		}
		stmt.variable = strings.TrimSpace(header[:equals])
		rangeText := strings.TrimSpace(header[equals+1:])
		toAt := statefulTopLevelWord(rangeText, "to")
		if toAt < 0 {
			return nil, index, fmt.Errorf("line %d: for range missing to", line.line)
		}
		fromText := strings.TrimSpace(rangeText[:toAt])
		toText := strings.TrimSpace(rangeText[toAt+2:])
		if byAt := statefulTopLevelWord(toText, "by"); byAt >= 0 {
			stepText := strings.TrimSpace(toText[byAt+2:])
			toText = strings.TrimSpace(toText[:byAt])
			var err error
			stmt.step, err = parseStatefulExpression(stepText)
			if err != nil {
				return nil, index, fmt.Errorf("line %d: %w", line.line, err)
			}
		}
		var err error
		stmt.from, err = parseStatefulExpression(fromText)
		if err != nil {
			return nil, index, fmt.Errorf("line %d: %w", line.line, err)
		}
		stmt.to, err = parseStatefulExpression(toText)
		if err != nil {
			return nil, index, fmt.Errorf("line %d: %w", line.line, err)
		}
	}
	body, err := p.parseBlock(index+1, line.indent)
	if err != nil {
		return nil, index, err
	}
	stmt.body = body
	return stmt, statefulBlockEnd(p.lines, index+1, line.indent), nil
}

func (p *statefulSourceParser) parseWhile(index int) (*statefulWhileStmt, int, error) {
	line := p.lines[index]
	conditionText := strings.TrimSpace(strings.TrimPrefix(line.text, "while"))
	if conditionText == "" {
		return nil, index, fmt.Errorf("line %d: while loop has no condition", line.line)
	}
	condition, err := parseStatefulExpression(conditionText)
	if err != nil {
		return nil, index, fmt.Errorf("line %d: %w", line.line, err)
	}
	body, err := p.parseBlock(index+1, line.indent)
	if err != nil {
		return nil, index, err
	}
	if len(body) == 0 {
		return nil, index, fmt.Errorf("line %d: while loop body is empty", line.line)
	}
	p.program.usesState = true
	return &statefulWhileStmt{line: line.line, condition: condition, body: body},
		statefulBlockEnd(p.lines, index+1, line.indent), nil
}

func (p *statefulSourceParser) parseSimple(line statefulLogicalLine) ([]statefulStmt, error) {
	text := strings.TrimSpace(line.text)
	if strings.HasPrefix(text, "alertcondition(") {
		return []statefulStmt{&statefulNoopStmt{line: line.line}}, nil
	}
	parts := []string{text}
	// Multiple persistent declarations in one statement repeat the `var`
	// keyword after each comma. Do not split generic types such as
	// `map<string, float>`, whose comma is part of the type annotation.
	if strings.HasPrefix(text, "var ") && strings.Contains(text, ", var ") && len(splitTopLevel(text)) > 1 {
		parts = splitTopLevel(text)
	}
	out := []statefulStmt{}
	for _, part := range parts {
		if assignment, ok, err := parseStatefulAssignment(part, line.line); ok || err != nil {
			if err != nil {
				return nil, err
			}
			out = append(out, assignment)
			if len(assignment.targets) > 1 || statefulExpressionContainsState(assignment.expression) {
				p.program.usesState = true
			}
			continue
		}
		expression, err := parseStatefulExpression(part)
		if err != nil {
			return nil, fmt.Errorf("line %d: %w", line.line, err)
		}
		out = append(out, &statefulExprStmt{line: line.line, expression: expression})
		if statefulExpressionContainsState(expression) {
			p.program.usesState = true
		}
	}
	return out, nil
}

func parseStatefulAssignment(text string, line int) (*statefulAssignStmt, bool, error) {
	trimmed := strings.TrimSpace(text)
	operatorAt, operator := statefulAssignmentOperator(trimmed)
	if operatorAt < 0 {
		return nil, false, nil
	}
	left := strings.TrimSpace(trimmed[:operatorAt])
	right := strings.TrimSpace(trimmed[operatorAt+len(operator):])
	if right == "" {
		return nil, true, fmt.Errorf("line %d: assignment has no expression", line)
	}
	stmt := &statefulAssignStmt{line: line, op: operator}
	if strings.HasPrefix(left, "[") && strings.HasSuffix(left, "]") {
		for _, name := range splitTopLevel(strings.TrimSpace(left[1 : len(left)-1])) {
			name = strings.TrimSpace(name)
			if !statefulIdentifierPattern.MatchString(name) {
				return nil, true, fmt.Errorf("line %d: invalid tuple target %q", line, name)
			}
			stmt.targets = append(stmt.targets, name)
		}
	} else {
		words := strings.Fields(left)
		if len(words) == 0 {
			return nil, true, fmt.Errorf("line %d: assignment has no target", line)
		}
		stmt.persistent = words[0] == "var" || words[0] == "varip"
		name := words[len(words)-1]
		if !statefulIdentifierPattern.MatchString(name) {
			return nil, true, fmt.Errorf("line %d: invalid assignment target %q", line, name)
		}
		stmt.targets = []string{name}
	}
	expression, err := parseStatefulExpression(right)
	if err != nil {
		return nil, true, fmt.Errorf("line %d: %w", line, err)
	}
	stmt.expression = expression
	return stmt, true, nil
}

func (p *statefulSourceParser) readObjectLimits(text string) {
	bodies := findCallBodies(text, "indicator")
	positionalNames := indicatorDeclarationProperties
	if len(bodies) == 0 {
		bodies = findCallBodies(text, "study")
		positionalNames = studyDeclarationProperties
	}
	if len(bodies) == 0 {
		return
	}
	properties := extractDeclarationProperties(parseCallArguments(bodies[0]), positionalNames)
	read := func(key string, fallback int) int {
		switch value := properties[key].(type) {
		case int:
			if value > 0 {
				return value
			}
		case float64:
			if value > 0 {
				return int(value)
			}
		}
		return fallback
	}
	p.program.maxBoxes = read("max_boxes_count", p.program.maxBoxes)
	p.program.maxLines = read("max_lines_count", p.program.maxLines)
	p.program.maxLabels = read("max_labels_count", p.program.maxLabels)
}

func statefulBlockEnd(lines []statefulLogicalLine, index, parentIndent int) int {
	for index < len(lines) && lines[index].indent > parentIndent {
		index++
	}
	return index
}
