package agentcore

import "context"

// RunContext is threaded through every tool of a turn. It is the only channel
// that reaches code the agent runtime treats as a black box: the account the
// turn belongs to, the mutable turn state the supervisor's tools write, and the
// cards collected along the way.
type RunContext struct {
	Account string
	State   *TurnState
	Cards   *[]Card
}

type runContextKey struct{}

func WithRunContext(ctx context.Context, run *RunContext) context.Context {
	return context.WithValue(ctx, runContextKey{}, run)
}

func RunContextFrom(ctx context.Context) (*RunContext, bool) {
	run, ok := ctx.Value(runContextKey{}).(*RunContext)
	return run, ok
}

// AddCard appends a card to the turn, if the context carries a turn.
func (run *RunContext) AddCard(card Card) {
	if run == nil || run.Cards == nil {
		return
	}

	*run.Cards = append(*run.Cards, card)
}
