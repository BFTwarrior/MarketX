package pineruntime

import (
	"errors"
	"fmt"
	"math"
	"strings"
)

const statefulMaxLoopIterations = 10000

var (
	errStatefulBreak    = errors.New("break")
	errStatefulContinue = errors.New("continue")
)

func (vm *statefulVM) executeBlock(statements []statefulStmt, scope *statefulScope) (statefulValue, error) {
	last := statefulNA()
	for _, raw := range statements {
		var err error
		switch statement := raw.(type) {
		case *statefulAssignStmt:
			last, err = vm.executeAssignment(statement, scope)
		case *statefulExprStmt:
			last, err = vm.evaluate(statement.expression, scope)
		case *statefulIfStmt:
			last, err = vm.executeIf(statement, scope)
		case *statefulForStmt:
			last, err = vm.executeFor(statement, scope)
		case *statefulWhileStmt:
			last, err = vm.executeWhile(statement, scope)
		case *statefulControlStmt:
			if statement.kind == "break" {
				err = errStatefulBreak
			} else {
				err = errStatefulContinue
			}
		case *statefulNoopStmt:
			continue
		default:
			err = fmt.Errorf("unsupported statement at line %d", raw.lineNumber())
		}
		if err != nil {
			return statefulNA(), fmt.Errorf("line %d: %w", raw.lineNumber(), err)
		}
	}
	return last, nil
}

func (vm *statefulVM) executeAssignment(statement *statefulAssignStmt, scope *statefulScope) (statefulValue, error) {
	if len(statement.targets) == 0 {
		return statefulNA(), fmt.Errorf("assignment has no target")
	}
	targetScope := scope
	if statement.persistent && scope.varScope != nil {
		targetScope = scope.varScope
		if cell, ok := targetScope.local(statement.targets[0]); ok && cell.initialized {
			return cell.value, nil
		}
	}
	previousTarget := vm.assigningName
	vm.assigningName = statement.targets[0]
	value, err := vm.evaluate(statement.expression, scope)
	vm.assigningName = previousTarget
	if err != nil {
		return statefulNA(), err
	}
	if len(statement.targets) > 1 {
		if value.kind != statefulValueTuple {
			return statefulNA(), fmt.Errorf("tuple assignment expects %d values", len(statement.targets))
		}
		for index, name := range statement.targets {
			assigned := statefulNA()
			if index < len(value.tuple) {
				assigned = cloneStatefulValue(value.tuple[index])
			}
			cell := scope.ensure(name)
			cell.value, cell.initialized = assigned, true
		}
		return value, nil
	}
	name := statement.targets[0]
	cell := targetScope.ensure(name)
	if statement.op == ":=" || strings.HasSuffix(statement.op, "=") && statement.op != "=" {
		if existing, ok := scope.lookup(name); ok {
			cell = existing
		}
	}
	switch statement.op {
	case "+=", "-=", "*=", "/=", "%=":
		value, err = statefulBinary(strings.TrimSuffix(statement.op, "="), cell.value, value)
		if err != nil {
			return statefulNA(), err
		}
	}
	cell.value, cell.initialized = cloneStatefulValue(value), true
	return value, nil
}

func (vm *statefulVM) executeIf(statement *statefulIfStmt, scope *statefulScope) (statefulValue, error) {
	for _, branch := range statement.branches {
		condition, err := vm.evaluate(branch.condition, scope)
		if err != nil {
			return statefulNA(), err
		}
		truthy, err := vm.booleanValue(condition)
		if err != nil {
			return statefulNA(), err
		}
		if truthy {
			return vm.executeBlock(branch.body, scope)
		}
	}
	if statement.other != nil {
		return vm.executeBlock(statement.other, scope)
	}
	return statefulNA(), nil
}

func (vm *statefulVM) executeFor(statement *statefulForStmt, scope *statefulScope) (statefulValue, error) {
	last := statefulNA()
	iterations := 0
	loopCell := scope.ensure(statement.variable)
	if statement.in != nil {
		iterable, err := vm.evaluate(statement.in, scope)
		if err != nil {
			return statefulNA(), err
		}
		values := []statefulValue{}
		if iterable.kind == statefulValueArray && iterable.array != nil {
			values = append(values, iterable.array.values...)
		} else if iterable.kind == statefulValueTuple {
			values = append(values, iterable.tuple...)
		} else {
			return statefulNA(), fmt.Errorf("foreach expects an array")
		}
		for _, value := range values {
			iterations++
			if iterations > statefulMaxLoopIterations {
				return statefulNA(), fmt.Errorf("loop iteration limit exceeded")
			}
			loopCell.value, loopCell.initialized = cloneStatefulValue(value), true
			last, err = vm.executeBlock(statement.body, scope)
			if errors.Is(err, errStatefulBreak) {
				return last, nil
			}
			if errors.Is(err, errStatefulContinue) {
				continue
			}
			if err != nil {
				return statefulNA(), err
			}
		}
		return last, nil
	}
	fromValue, err := vm.evaluate(statement.from, scope)
	if err != nil {
		return statefulNA(), err
	}
	from := int(math.Round(statefulNumeric(fromValue)))
	stepSize := 1
	if statement.step != nil {
		stepValue, err := vm.evaluate(statement.step, scope)
		if err != nil {
			return statefulNA(), err
		}
		stepSize = int(math.Round(statefulNumeric(stepValue)))
		if stepSize <= 0 {
			return statefulNA(), fmt.Errorf("for loop step must be greater than zero")
		}
	}
	// Pine re-evaluates the `to` expression on each iteration.  This matters
	// when the loop body removes array elements.
	for current := from; ; {
		toValue, err := vm.evaluate(statement.to, scope)
		if err != nil {
			return statefulNA(), err
		}
		to := int(math.Round(statefulNumeric(toValue)))
		step := stepSize
		if from > to {
			step = -stepSize
		}
		if (step > 0 && current > to) || (step < 0 && current < to) {
			break
		}
		iterations++
		if iterations > statefulMaxLoopIterations {
			return statefulNA(), fmt.Errorf("loop iteration limit exceeded")
		}
		loopCell.value, loopCell.initialized = statefulNumber(float64(current)), true
		last, err = vm.executeBlock(statement.body, scope)
		if errors.Is(err, errStatefulBreak) {
			break
		}
		if !errors.Is(err, errStatefulContinue) && err != nil {
			return statefulNA(), err
		}
		current += step
	}
	return last, nil
}

func (vm *statefulVM) executeWhile(statement *statefulWhileStmt, scope *statefulScope) (statefulValue, error) {
	last := statefulNA()
	for iterations := 0; ; iterations++ {
		if iterations >= statefulMaxLoopIterations {
			return statefulNA(), fmt.Errorf("loop iteration limit exceeded")
		}
		condition, err := vm.evaluate(statement.condition, scope)
		if err != nil {
			return statefulNA(), err
		}
		truthy, err := vm.booleanValue(condition)
		if err != nil {
			return statefulNA(), err
		}
		if !truthy {
			return last, nil
		}
		last, err = vm.executeBlock(statement.body, scope)
		if errors.Is(err, errStatefulBreak) {
			return last, nil
		}
		if errors.Is(err, errStatefulContinue) {
			continue
		}
		if err != nil {
			return statefulNA(), err
		}
	}
}

func (vm *statefulVM) evaluate(expression statefulExpr, scope *statefulScope) (statefulValue, error) {
	switch value := expression.(type) {
	case *statefulLiteralExpr:
		return cloneStatefulValue(value.value), nil
	case *statefulIdentifierExpr:
		return vm.resolveIdentifier(value.name, scope)
	case *statefulUnaryExpr:
		operand, err := vm.evaluate(value.value, scope)
		if err != nil {
			return statefulNA(), err
		}
		if value.operator == "not" {
			truthy, err := vm.booleanValue(operand)
			if err != nil {
				return statefulNA(), err
			}
			return statefulBool(!truthy), nil
		}
		number := statefulNumeric(operand)
		if !statefulUsable(number) {
			return statefulNA(), nil
		}
		if value.operator == "+" {
			return statefulNumber(number), nil
		}
		return statefulNumber(-number), nil
	case *statefulBinaryExpr:
		left, err := vm.evaluate(value.left, scope)
		if err != nil {
			return statefulNA(), err
		}
		if value.operator == "and" || value.operator == "or" {
			leftTruthy, err := vm.booleanValue(left)
			if err != nil {
				return statefulNA(), err
			}
			// Pine v6 evaluates logical operators lazily. Earlier versions
			// evaluate both operands even when the left side decides the result.
			if vm.version >= 6 {
				if value.operator == "and" && !leftTruthy {
					return statefulBool(false), nil
				}
				if value.operator == "or" && leftTruthy {
					return statefulBool(true), nil
				}
			}
			right, err := vm.evaluate(value.right, scope)
			if err != nil {
				return statefulNA(), err
			}
			rightTruthy, err := vm.booleanValue(right)
			if err != nil {
				return statefulNA(), err
			}
			if value.operator == "and" {
				return statefulBool(leftTruthy && rightTruthy), nil
			}
			return statefulBool(leftTruthy || rightTruthy), nil
		}
		right, err := vm.evaluate(value.right, scope)
		if err != nil {
			return statefulNA(), err
		}
		return statefulBinary(value.operator, left, right)
	case *statefulTernaryExpr:
		condition, err := vm.evaluate(value.condition, scope)
		if err != nil {
			return statefulNA(), err
		}
		truthy, err := vm.booleanValue(condition)
		if err != nil {
			return statefulNA(), err
		}
		if truthy {
			return vm.evaluate(value.whenTrue, scope)
		}
		return vm.evaluate(value.whenFalse, scope)
	case *statefulFieldExpr:
		return vm.evaluateField(value, scope)
	case *statefulIndexExpr:
		return vm.evaluateIndex(value, scope)
	case *statefulTupleExpr:
		out := make([]statefulValue, len(value.values))
		for index, item := range value.values {
			evaluated, err := vm.evaluate(item, scope)
			if err != nil {
				return statefulNA(), err
			}
			out[index] = cloneStatefulValue(evaluated)
		}
		return statefulValue{kind: statefulValueTuple, tuple: out}, nil
	case *statefulCallExpr:
		return vm.evaluateCall(value, scope)
	default:
		return statefulNA(), fmt.Errorf("unsupported expression")
	}
}

func (vm *statefulVM) booleanValue(value statefulValue) (bool, error) {
	if vm.version >= 6 && value.kind != statefulValueBool {
		return false, fmt.Errorf("Pine v6 condition expects bool, got %s", statefulKindName(value.kind))
	}
	return statefulTruthy(value), nil
}

func statefulKindName(kind statefulValueKind) string {
	switch kind {
	case statefulValueNA:
		return "na"
	case statefulValueNumber:
		return "number"
	case statefulValueBool:
		return "bool"
	case statefulValueString:
		return "string"
	case statefulValueColor:
		return "color"
	case statefulValueTuple:
		return "tuple"
	case statefulValueRecord:
		return "UDT"
	case statefulValueArray:
		return "array"
	case statefulValueMap:
		return "map"
	case statefulValueMatrix:
		return "matrix"
	case statefulValueObject:
		return "drawing"
	case statefulValuePlot:
		return "plot"
	default:
		return "unknown"
	}
}

