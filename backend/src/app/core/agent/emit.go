package agentcore

import "context"

// Event is one thing that happened during a turn, in the order it happened.
// The transport only forwards; it never invents an event the runtime did not
// produce, which is what keeps the progress line honest.
type Event struct {
	Type  string `json:"type"`            // phase | route | delta | tool | done | error
	Role  string `json:"role,omitempty"`  // supervisor | analyzer | executor
	Route string `json:"route,omitempty"` // the supervisor's decision
	Text  string `json:"text,omitempty"`  // a model delta
	Tool  string `json:"tool,omitempty"`
	Phase string `json:"phase,omitempty"` // start | end
	Error string `json:"error,omitempty"`
}

type Emitter func(Event)

type emitterKey struct{}

func WithEmitter(ctx context.Context, emit Emitter) context.Context {
	return context.WithValue(ctx, emitterKey{}, emit)
}

// Emit is a no-op when the turn is not being streamed, so the blocking path and
// the streaming path share one implementation.
func Emit(ctx context.Context, event Event) {
	if emit, ok := ctx.Value(emitterKey{}).(Emitter); ok && emit != nil {
		emit(event)
	}
}
