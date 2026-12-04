package pineruntime

import (
	"fmt"
	"regexp"
	"strings"
)

func objectAssignmentRegex(apiName string) *regexp.Regexp {
	escaped := strings.ReplaceAll(apiName, ".", `\.`)
	return regexp.MustCompile(`^(?:(?:(?:var|varip|const|simple|series)\s+)*(?:line|label|box|table)\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*(?::=|=)\s*` + escaped + `\s*\(`)
}

func objectCreationCalls(lines []sourceLine, apiName string) []pineObjectCall {
	out := []pineObjectCall{}
	re := objectAssignmentRegex(apiName)
	bareCall := regexp.MustCompile(`^` + regexp.QuoteMeta(apiName) + `\s*\(`)
	logicalLines := coalesceObjectCallLines(lines, apiName)
	for index, line := range logicalLines {
		match := re.FindStringSubmatch(line.text)
		bodies := findCallBodies(line.text, apiName)
		if len(bodies) == 0 {
			continue
		}
		variable := ""
		if len(match) > 0 {
			variable = match[1]
		} else if bareCall.MatchString(strings.TrimSpace(line.text)) {
			// Pine permits bare drawing constructors. Give them a stable synthetic
			// handle so the common style/segment machinery still applies.
			variable = fmt.Sprintf("%s_%d", strings.ReplaceAll(apiName, ".", "_"), index+1)
		} else {
			continue
		}
		out = append(out, pineObjectCall{
			line:       line,
			variable:   variable,
			args:       parseCallArguments(bodies[0]),
			condition:  enclosingIfCondition(logicalLines, index),
			persistent: regexp.MustCompile(`^(?:var|varip)\b`).MatchString(strings.TrimSpace(line.text)),
		})
	}
	return out
}

// coalesceObjectCallLines keeps the vector object scanner source-line based,
// while accepting Pine's valid multiline constructor formatting. Consumed
// continuation lines remain as empty placeholders so physical line indexes and
// enclosing block indentation stay stable for condition analysis.
func coalesceObjectCallLines(lines []sourceLine, apiName string) []sourceLine {
	logical := append([]sourceLine(nil), lines...)
	callPattern := regexp.MustCompile(regexp.QuoteMeta(apiName) + `\s*\(`)
	for index := 0; index < len(logical); index++ {
		if !callPattern.MatchString(logical[index].text) || statefulDelimiterBalance(logical[index].text) <= 0 {
			continue
		}
		combined := logical[index].text
		end := index
		for end+1 < len(logical) && statefulDelimiterBalance(combined) > 0 {
			end++
			if strings.TrimSpace(logical[end].text) == "" {
				continue
			}
			combined += " " + strings.TrimSpace(logical[end].text)
		}
		if statefulDelimiterBalance(combined) != 0 {
			continue
		}
		logical[index].text = combined
		for consumed := index + 1; consumed <= end; consumed++ {
			logical[consumed].text = ""
		}
		index = end
	}
	return logical
}

func enclosingIfCondition(lines []sourceLine, index int) string {
	conditions := []string{}
	currentIndex := index
	currentIndent := lines[index].indent
	for {
		found := false
		for cursor := currentIndex - 1; cursor >= 0; cursor-- {
			candidate := lines[cursor]
			if candidate.text == "" || candidate.indent >= currentIndent {
				continue
			}
			condition := branchPredicate(lines, cursor)
			if condition != "" {
				conditions = append(conditions, condition)
				currentIndex = cursor
				currentIndent = candidate.indent
				found = true
				break
			}
			// The first non-conditional statement at column zero proves there is
			// no enclosing ancestor block beyond this point.
			if candidate.indent == 0 {
				break
			}
		}
		if !found {
			break
		}
	}
	if len(conditions) == 0 {
		return ""
	}
	parts := make([]string, 0, len(conditions))
	for index := len(conditions) - 1; index >= 0; index-- {
		parts = append(parts, "("+conditions[index]+")")
	}
	return strings.Join(parts, " and ")
}

func branchPredicate(lines []sourceLine, index int) string {
	candidate := lines[index]
	if strings.HasPrefix(candidate.text, "else") {
		branch := strings.TrimSpace(strings.TrimPrefix(candidate.text, "else"))
		parents := precedingBranchConditions(lines, index, candidate.indent)
		if strings.HasPrefix(branch, "if ") || strings.HasPrefix(branch, "if(") {
			conditions := append([]string{}, parents...)
			conditions = append(conditions, branchCondition(branch))
			return conjunctionWithNegatedParents(conditions)
		}
		if len(parents) > 0 {
			parts := make([]string, 0, len(parents))
			for _, parent := range parents {
				parts = append(parts, fmt.Sprintf("not (%s)", parent))
			}
			return strings.Join(parts, " and ")
		}
		return ""
	}
	if strings.HasPrefix(candidate.text, "if ") || candidate.text == "if" || strings.HasPrefix(candidate.text, "if(") {
		return branchCondition(candidate.text)
	}
	return ""
}

func branchCondition(text string) string {
	condition := strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(text, "if"), "("))
	if strings.HasPrefix(text, "if(") && strings.HasSuffix(condition, ")") {
		condition = strings.TrimSuffix(condition, ")")
	}
	return condition
}

func conjunctionWithNegatedParents(conditions []string) string {
	if len(conditions) == 0 {
		return ""
	}
	parts := make([]string, 0, len(conditions))
	for index, condition := range conditions {
		if index == len(conditions)-1 {
			parts = append(parts, "("+condition+")")
		} else {
			parts = append(parts, fmt.Sprintf("not (%s)", condition))
		}
	}
	return strings.Join(parts, " and ")
}

func precedingBranchConditions(lines []sourceLine, index, indent int) []string {
	conditions := []string{}
	for cursor := index - 1; cursor >= 0; cursor-- {
		candidate := lines[cursor]
		if candidate.indent < indent {
			break
		}
		if candidate.indent != indent {
			continue
		}
		if strings.HasPrefix(candidate.text, "if ") || candidate.text == "if" {
			conditions = append(conditions, branchCondition(candidate.text))
			break
		}
		if strings.HasPrefix(candidate.text, "else if ") || strings.HasPrefix(candidate.text, "else if(") {
			conditions = append(conditions, branchCondition(strings.TrimSpace(strings.TrimPrefix(candidate.text, "else"))))
		}
	}
	for left, right := 0, len(conditions)-1; left < right; left, right = left+1, right-1 {
		conditions[left], conditions[right] = conditions[right], conditions[left]
	}
	return conditions
}

func conditionIndices(condition string, context *evalContext, errors *[]RuntimeError, lineNumber int) []int {
	if strings.TrimSpace(condition) == "" {
		return []int{0}
	}
	value, err := evaluateExpression(condition, context)
	if err != nil {
		*errors = append(*errors, RuntimeError{Line: lineNumber, Message: err.Error()})
		return []int{}
	}
	out := []int{}
	for index := range context.candles {
		if truthyAt(value, index, len(context.candles)) {
			out = append(out, index)
		}
	}
	return out
}

func objectCreationIndices(call pineObjectCall, context *evalContext, errors *[]RuntimeError) []int {
	starts := conditionIndices(call.condition, context, errors, call.line.number)
	if strings.TrimSpace(call.condition) == "" && !call.persistent {
		starts = make([]int, len(context.candles))
		for index := range starts {
			starts[index] = index
		}
	}
	if call.persistent && len(starts) > 1 {
		return starts[:1]
	}
	return starts
}

func rawArg(args callArguments, name string, index int) string {
	if value := args.named[name]; value != "" {
		return value
	}
	if index >= 0 && index < len(args.positional) {
		return args.positional[index]
	}
	return ""
}

func objectSetterExpression(lines []sourceLine, apiName string, variable string, method string, argIndex int) string {
	callName := apiName + ".set_" + method
	callPattern := regexp.MustCompile(`^` + regexp.QuoteMeta(callName) + `\s*\(`)
	for _, line := range coalesceObjectCallLines(lines, callName) {
		if !callPattern.MatchString(line.text) {
			continue
		}
		bodies := findCallBodies(line.text, callName)
		if len(bodies) == 0 {
			continue
		}
		args := parseCallArguments(bodies[0])
		if len(args.positional) > 0 && strings.TrimSpace(args.positional[0]) == variable && argIndex < len(args.positional) {
			return args.positional[argIndex]
		}
	}
	return ""
}
