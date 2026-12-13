# Identity, State, and Mutation: Rethinking the Object Model

## Introduction

Much of the history of programming languages can be read as an effort to separate the meaning of a program from the machinery that executes it. We no longer have to name processor registers, lay out memory addresses, or arrange machine instructions by hand. Structured programming gave control flow dedicated constructs. Abstract data types and object-oriented programming gave us ways to hide design decisions. Type systems took on some of the responsibility for checking how components fit together.

Through all of this, one of the most basic operations in conventional programming survived almost unchanged: writing a new value into an existing memory location. Object-oriented programming gave that operation a second job. Mutation became a way not merely to implement a computation, but to model change in the domain. An account balance changes, so we update a field. An order advances, so we assign a new status. A system is reconfigured, so we alter the object that represents its configuration. The correspondence is familiar enough to pass unquestioned.

But does a change in the world require a change to the instance that represents it? Can an object define the evolution of its own state without mutating itself? What would that mean for encapsulation, type systems, concurrency, and the architecture of a larger program? And is a state transition important enough to name in the language itself?

These are the questions behind successors in Okkama.

## 1. Historical background

### The object as a participant in a simulation

Ole-Johan Dahl and Kristen Nygaard began work on Simula in the early 1960s to solve problems in computer simulation. They needed a way to express entities with their own state and lifetime that could interact with one another. Simula developed constructs that would come to define object-oriented programming: classes, objects, inheritance, virtual operations, and dynamic instance creation. Nygaard and Dahl describe the development of these mechanisms in *The Development of the SIMULA Languages* [1].

In a simulation it is natural to think of an object as something that persists in time. A participant retains its identity while its dealings with others change its state. A mutable region of memory, reached through a reference that stays the same, expresses that model rather well. But a historically useful representation need not be a semantic requirement. Mutation served the simulation model; that does not make mutation a prerequisite for object-oriented programming.

### The problem of assignment

While object-oriented programming was taking shape, researchers were developing formal ways to establish the correctness of imperative programs. In 1969, C. A. R. Hoare published *An Axiomatic Basis for Computer Programming* [2]. The assignment axiom, written here in simplified form, is fundamental to that account:

```text
{ P[E/x] } x := E { P }
```

The precondition is obtained by substituting expression `E` for free occurrences of `x` in postcondition `P`. Assignment is now something we can reason about as a transformation of program state, not merely a write to memory. As programs add pointers, shared objects, and aliasing, however, identifying the consequences of a particular assignment becomes harder.

In his 1978 paper *Can Programming Be Liberated from the von Neumann Style?* [3], John Backus challenged the extent to which conventional languages tie the meaning of a program to the state of the machine. He proposed a style based on functional composition and algebraic properties. He was not arguing against object orientation in particular, but his question survives inside the mutable object model: how much of a program’s meaning should depend on the sequence in which state is changed?

## 2. Three notions of identity

A conventional object reference often stands in for three different ideas:

- **Instance identity** tells us whether two references designate the same runtime instance.
- **Domain identity** tells us whether two representations concern the same entity in the modeled world.
- **Value equality** tells us whether values or states are equal under some chosen semantics.

Consider account number 42:

```text
Account #42, balance = 100
Account #42, balance = 150
Account #42, balance = 120
```

This is one domain entity in three distinct states. It need not be one runtime instance. Two instances can describe the same state of the same account; two accounts can have identical balances and still be different entities. Instance identity, domain identity, and value equality answer different questions.

That distinction fits Domain-Driven Design. In Eric Evans’s account of entities and value objects [4], an entity’s continuity does not reduce to its current attributes. Yet an entity need not be represented by a mutable object. A stable domain identifier can preserve its continuity while each state is represented by a separate immutable value.

## 3. Identity as a relation between states

Clojure gives a particularly clear account of this model. Its discussion of values and change [5] distinguishes an identity from the value that describes it at a given moment. The value itself need not change; what changes is the association between the identity and its current value. In the simplest model:

```text
current : Identity × Time → State
```

For one account this might be:

```text
current(42, t₀) = Account(42, 100)
current(42, t₁) = Account(42, 150)
current(42, t₂) = Account(42, 120)
```

A component that retained the value at `t₀` can still work with it at `t₂`. With a mutable instance, such a snapshot typically has to be copied or materialized explicitly. With immutable states, retaining the earlier value is enough.

The next question is who decides which value is current. Clojure supplies mechanisms for coordinating changes to references. A successor in Okkama has a narrower job: it constructs a next state. It does not decide which candidate state the rest of the system should recognize as current. That remains an architectural decision.

```text
1. Construction of the next state
2. Publication of the current state
```

The first operation computes a value. The second manages an identity over time and coordinates the components that act on it. A mutable instance often makes the two look like a single operation.

## 4. Aliasing and the limits of local reasoning

Suppose names `a` and `b` refer to the same instance:

```text
a ───┐
     ├──> Object { balance = 100 }
b ───┘
```

Mutation through `a` can affect what we subsequently observe through `b`:

```java
Account a = new Account(100);
Account b = a;

a.deposit(50);

assert b.balance() == 150;
```

To know what `b.balance()` returns, it is no longer enough to inspect operations performed through `b`. We must take into account any relevant aliases and the writes made through them. The problem becomes more visible when the reference crosses component boundaries:

```text
Application Service ──┐
Reporting Component ──┼──> Account
Audit Component ──────┘
```

Encapsulation can constrain mutation to a well-designed public interface. It does not stop the effects of those public operations from reaching other holders of the reference.

### Formal approaches

John Reynolds’s *Separation Logic: A Logic for Shared Mutable Data Structures* [6] describes ways to reason about programs over shared mutable storage. The separating conjunction allows assertions about disjoint portions of the heap to be composed. Separation logic aims to preserve local reasoning without removing mutation. Ownership, uniqueness, and borrowing disciplines approach the problem from other directions: all constrain what may change through shared state.

Immutable objects take another path. Instead of proving that a write to the shared instance is permissible, they rule out that write to its own fields:

```text
a ─────> Object { balance = 150 }

b ─────> Object { balance = 100 }
```

That is a deliberately narrow guarantee. An object can still hold a reference to a resource, atomic cell, database connection, or another component whose behavior varies over time. The absence of writes to the original receiver’s fields does not imply transitive immutability or the absence of external state. A successor eliminates one kind of change through aliases, not every possible means by which two components can affect each other.

## 5. A temporal dimension of encapsulation

In the [article on caps](/articles/caps-semantics/), the question was how to hide an object’s internal representation. There is another question: how stable are a consumer’s observations over time?

A component can receive an object whose representation is completely hidden and use only its public interface. That satisfies the usual structural account of encapsulation. Yet a second component may change what the first component observes, without the first having initiated a change. Independence from a representation does not by itself give independence from other consumers’ actions.

I call this a **temporal dimension of encapsulation**. It is a lens for analyzing an object model, not a new definition of encapsulation. Holding a concrete immutable state gives a component a stable basis for computation: a successor constructed elsewhere does not change the value of a field in the instance it already holds.

This stability does not extend automatically to arbitrary actions. An action might read a clock, make a request, or consult a changing resource. Stability of the receiver’s own state and stability of all its observable behavior are different guarantees. The first can follow from the object model; the second requires restrictions on effects.

## 6. A model of state transitions

Let the field types of an object `T` define a state space, and let one concrete state be a tuple:

```text
S = T₁ × T₂ × ... × Tₙ
```

```text
s = (v₁, v₂, ..., vₙ)
```

In an idealized effect-free model, an action maps a receiver state and arguments to a result:

```text
f : S × A → R
```

Here `S` is the state space, `A` the argument space, and `R` the result space. When the result belongs to the same state space, we obtain a transition:

```text
δ : S × A → S
```

If the operation can reject an input for domain reasons, extend the result with an error alternative:

```text
δ : S × A → S + E
```

The plus sign denotes a sum type; `E` is the space of errors. This model describes success and failure abstractly. It omits effects, nontermination, and runtime failure. To reason about effects, include a parameter `W` for the relevant state of the outside world:

```text
δ : S × A × W → (S + E) × W
```

The successor leaves the original value `s` intact, but it can change `W`. A failure might look like this:

```text
δ(s, a, w₀) = (error, w₁)
```

If no successor was returned, it does not follow that:

```text
w₀ = w₁
```

Receiver immutability is not a transaction over the effects of the computation.

### Differential state construction

An Okkama successor describes a partial set of replacements for the receiver’s fields. Let `K` contain the indices of fields the transition replaces. The next state is:

```text
s′ = (v′₁, v′₂, …, v′ₙ)

v′ᵢ = uᵢ  if i ∈ K
v′ᵢ = vᵢ  if i ∉ K
```

A field that the transition leaves alone keeps its value. The operation can therefore be understood as computing a partial change and using it to construct the next instance. I use **differential state construction** as a descriptive name for this idea, not as the name of an established formal system.

## 7. Successors in Okkama

Consider a pair whose two components can trade places:

```typescript okkama
object Pair {
    has first, second is int;

    Pair(:first, :second);

    swapped() is ^Pair {
        ^first = second;
        ^second = first;
    }

    cap Values {
        left is int { first; }
        right is int { second; }
    }
}
```

The return annotation `is ^Pair` declares a successor. The body stages the new field values. Reads of fields refer to the original receiver, so calling `swapped()` on a pair `(10, 20)` yields `(20, 10)`:

```text
^first  = original.second
^second = original.first
```

The first replacement does not change the input to the second. Sequential assignment would ordinarily need a temporary variable or a multiple-assignment construct. This does not mean the expressions in a successor run in parallel: the body can perform ordered computations and effects. The distinction is between where values are read and where replacements are staged:

```text
Read space:  original object
Write space: successor object
```

If the action fails, the caller does not receive the proposed next state. The original receiver’s fields are unchanged. On success the caller receives the completed transition.

## 8. Why copying is not quite the same thing

Many languages can make modified versions of immutable values. Kotlin data classes generate a `copy()` method:

```kotlin
val updated = account.copy(
    balance = account.balance + amount
)
```

C# uses a `with` expression for nondestructive updates:

```csharp
var updated = account with {
    Balance = account.Balance + amount
};
```

Partial reconstruction by itself is not distinctive. The difference lies in what the language knows about the operation and how it fits the object model. A successor is a specialized action. It can be part of a behavioral contract; its implementation works from the owner’s internal state; its caller does not gain a general-purpose field replacement operation; and its result must be used.

Of course a Kotlin or C# method can perform a copy internally, leaving the caller with a behavioral object and no access to the representation. This is not a contest over which language can support good object design. The point is to make a familiar pattern a category of language semantics. An ordinary method *can* construct a next state. A successor tells the compiler that it *does*, so the compiler can apply rules specific to that intention.

## 9. Required use and linearity

Moving from a mutable to an immutable model changes the meaning of a familiar call. In imperative Java, `account.deposit(100);` might update the existing object. An immutable method such as `account.deposited(100);` might instead return a new value that the caller accidentally discards. Rust’s `#[must_use]` attribute can warn about a directly discarded result; the user can configure the severity of that lint.

In Okkama, required use is part of the successor’s semantics. In the excerpts below, assume `account` has the successor `deposited` defined in §12. This standalone call is rejected:

```typescript okkama intentionally-invalid
account.deposited(100);
```

The caller must pass, store, return, call another action on, or rebind to the result. A local binding is often an intermediate step, but an unused binding can be rejected too. For example, a caller can keep the result and go on to use it:

```typescript okkama
let updated = account.deposited(100);
let snapshot = updated::Snapshot;
Stdout().writeln(snapshot::amount);
```

There is a tempting analogy here with linear types. Philip Wadler’s *Linear Types Can Change the World!* [7] explores applying ideas from linear logic to languages and the organization of mutable computations. In the conventional comparison, linear use means using a value exactly once; affine use means using it at most once.

Successors impose neither discipline. We can retain more than one reference to the result, use it repeatedly, and keep using the original value:

```typescript okkama
let updated = account.deposited(100);
let first = updated;
let second = updated;
let first_snapshot = first::Snapshot;
let second_snapshot = second::Snapshot;
Stdout().writeln(first_snapshot::amount.string() + ", " + second_snapshot::amount.string());
```

We can also build several successors from the same state:

```typescript okkama
let first = account.deposited(100);
let second = account.deposited(200);
let first_snapshot = first::Snapshot;
let second_snapshot = second::Snapshot;
Stdout().writeln(first_snapshot::amount.string() + ", " + second_snapshot::amount.string());
```

Required use is a much narrower guarantee. It prevents a computed transition from being silently ignored. It does not limit how many times the result is used or give any component exclusive authority over the current state of a domain entity.

## 10. Rebinding names without mutating objects

Immutable objects need not prohibit rebinding local names. Okkama supports:

```typescript okkama
let account = Account();

account = account.deposited(100);
account = account.deposited(200);
```

Think of the local environment as a mapping from names to values:

```text
ρ : Name → Value
```

Rebinding computes the successor, then updates that mapping:

```text
s' = δ(ρ(account), amount)

ρ' = ρ[account ↦ s']
```

The value that used to be associated with `account` remains unchanged. What changes is the value the name designates. This permits a sequential, imperative shape:

```typescript okkama
for amounts -> amount {
    account = account.deposited(amount);
}
```

Or the same sequence of states can be obtained with a fold:

```typescript okkama
let account = amounts.reduce(Account()) -> current, amount {
    current.deposited(amount);
};
```

These excerpts assume the same `Account` as §12 and an `amounts` array containing valid deposits; they show different ways to compute the same sequence of states, not a claim that arbitrary effectful implementations are interchangeable.

Okkama limits rebinding to locals whose type has a successor. That ties the availability of the imperative idiom to a category of behavior on the type. It does not prove that every rebound value was produced by applying a successor to the preceding value. The compiler checks whether the type permits rebinding, not the provenance of every value assigned to the name. A stronger guarantee would require a different type discipline.

## 11. Successors and typestate

In *Typestate: A Programming Language Concept for Enhancing Software Reliability* [8], Robert Strom and Shaula Yemini refine the idea of a type. A type may say which operations are available in principle; typestate tracks the subset that is legal at a particular program point. A classic resource lifecycle gives the idea:

```text
Closed → Open → Closed
```

Reading is valid when the resource is open, not when it is closed. Both states can belong to one ordinary type, in which case the validity of a read may be decided dynamically. Typestate can move some of those checks to compile time.

A successor models a transition, but does not alone enforce typestate. These are three illustrative signatures on the same `Order` type:

```text
submitted() is ^Order
paid(amount is int) is ^Order
cancelled() is ^Order
```

Making `paid()` a successor does not establish that `submitted()` was called first. The action can enforce a domain rule dynamically. To rule out the call statically, one can instead give different phases distinct types:

```text
DraftOrder
    │ submitted()
    ▼
SubmittedOrder
    │ paid(payment)
    ▼
PaidOrder
```

An operation that is illegal in a phase is absent from that phase’s interface. The two kinds of transition are:

```text
Homogeneous transition:

    T → T

Heterogeneous transition:

    T₁ → T₂
```

A successor builds the next state of the same concrete object type. An ordinary action can return another type to represent a phase change. They can coexist: objects within one phase can evolve through successors, while a change of phase is represented as a change of type. How far to separate phases is a trade-off among the guarantees needed, the complexity of the model, and the cost of maintaining additional types.

## 12. Polymorphic transitions

A role can declare a successor:

```typescript okkama
role Depositable {
    deposited(amount is int) is ^Depositable;
}
```

A concrete object can implement the contract. The account below also supplies the read-only snapshot used in the preceding excerpts:

```typescript okkama
enum DepositError is Error = (non_positive);

object Account does Depositable {
    has balance is int = 0;

    Account();

    deposited(amount is int) is ^Account {
        confirm amount > 0 else throw DepositError.non_positive;
        ^balance = balance + amount;
    }

    cap Snapshot {
        amount is int { balance; }
    }
}
```

A consumer can abstract not only over what an object does, but also over how it can evolve. It need not know the representation or the concrete type. From the consumer’s point of view the result still satisfies the behavioral contract:

```text
R × A → R
```

Here `R` is a nominal role: matching a set of method signatures is not enough to implement it. What matters for this model is that a consumer can work with a sequence of states under the same role. Other object languages can approximate this by returning the same interface from a method. In Okkama, the role declaration retains the additional fact that the action is a successor.

## 13. Effects and the limits of the model

A successor can call other objects, perform I/O, and use external resources. Here is a variation on the account action, using `Stdout` from `io/stdout` in place of an audit sink:

```typescript okkama
deposited(amount is int) is ^Account {
    confirm amount > 0 else throw DepositError.non_positive;
    Stdout().writeln("Deposit received");
    ^balance = balance + amount;
}
```

The audit message is an effect even though the receiver never changes. A successor is not necessarily referentially transparent, deterministic, safe to retry, or free of observable consequences when it fails. Those guarantees would need additional mechanisms.

J. M. Lucassen and D. K. Gifford’s *Polymorphic Effect Systems* [9] explores how effects can enter static descriptions of computations. In schematic notation, a transition could carry an effect description `ε` alongside its output type:

```text
δ : S × A → S ! ε
```

The system could then distinguish pure transitions from those touching external resources. That comes at a cost in type inference, polymorphism, and interoperation with libraries. Okkama does not attempt a static proof that successors are pure. It draws the narrower line between mutating the receiver and constructing its next state.

## 14. Persistent data structures and the cost of immutability

Building a new state at every change raises an immediate question of cost. Deep-copying an object and all its collections each time could make the approach unusable. Fortunately, keeping several versions of a value does not require duplicating every part.

James Driscoll, Neil Sarnak, Daniel Sleator, and Robert Tarjan studied data structures that keep new and previous versions accessible in *Making Data Structures Persistent* [10]. Chris Okasaki’s *Purely Functional Data Structures* [11] develops techniques for implementing efficient immutable structures. One of the central tools is *structural sharing*: multiple versions retain references to the same unchanged parts.

```text
Original state                 Successor
      │                            │
      ├──── Original field         ├──── Updated field
      │                            │
      └─────────────┬──────────────┘
                    │
            Shared immutable data
```

There are three different implementation questions. Can a new outer instance reuse the values of unchanged fields? Can the collections themselves create new versions efficiently? Can an implementation sometimes eliminate physical allocations by analyzing lifetime and observable behavior? A successor does not guarantee an efficient answer at every level. Even with good structure sharing, allocation, garbage collection, and retention of prior versions can all cost something.

In principle, an implementation may be able to reuse storage when it proves that the old value can no longer be observed and that reuse preserves the semantics. This is related to work on uniqueness and linear types, but it is not a claim about any particular Okkama optimization. Performance has to be established for the implementation and workload in question.

## 15. Branching states and coordinating change

Thus far we have mostly treated state evolution as a sequence:

```text
s₀ → s₁ → s₂ → s₃
```

A successor has no requirement that a state have exactly one future. We can derive different candidates from a common state:

```text
           s₀
          /  \
        s₁    s₂
       /        \
     s₃          s₄
```

That is useful for simulation and for exploring outcomes without destroying the original state. It also means that an application with one canonical current state still needs a rule for coordination.

Suppose two components read the balance of the same account as 100. One computes a successor with balance 150; the other computes one with balance 130. If both operations should take effect, neither candidate alone is an adequate final result. The system must order the operations, detect a conflict, or apply a domain-specific merge. The successor does none of this.

Depending on the requirements, a system might use optimistic version checks, serialized application of transitions, atomic replacement, a transactional store, an actor, or an event-sourced design. These mechanisms make different promises. A successor can sit inside any of them; it does not replace them. Immutability lets us separate the computation of candidates from the coordination of competing changes. It does not remove the need for coordination.

## 16. An object model composed of contracts

In *On Understanding Data Abstraction, Revisited* [12], William Cook distinguishes object abstraction from abstract data types. Constructs can look alike on the surface and still have different semantic properties. A similar concern motivated parts of Okkama’s design.

An ordinary object method can compute a value, collaborate with another object, expose a representation, change state, or construct a separate object. A great deal of what the programmer means by calling a particular method is left to convention. Okkama names three narrower contracts:

- A **role** describes behavior available to a consumer.
- A **cap** describes a typed public projection.
- A **successor** declares an action for constructing the next state of its receiver.

Under the same simplifying assumptions about errors and effects as before:

```text
Behavior:

    f : S × A → R

Representation:

    π : S → V

State transition:

    δ : S × A → S
```

These contracts compose. A role may expose successors while restricting other behavior, and the outcomes of those transitions can be observed through caps. We can design how an object collaborates, how it is presented, and how its state evolves as distinct questions.

## 17. Guarantees and limitations

| Property | What the successor provides |
|---|---|
| Receiver immutability | It does not change the original receiver’s own fields. |
| Differential construction | Unchanged fields retain their values. |
| Original-state reads | Reading a receiver field uses the original state. |
| Explicit transitions | A successor is a distinct category of action. |
| Required use | The caller cannot silently discard the result. |
| Polymorphic transitions | Roles can declare successors. |
| Controlled rebinding | Locals of eligible types can be rebound explicitly. |
| Failure isolation | Failure does not leave a partially mutated receiver. |

| Not guaranteed | Why |
|---|---|
| Domain invariants or preservation of domain identity | These come from the model and its implementation. |
| Referential transparency or transactional effects | An action can interact with an external resource; its effects are not automatically undone. |
| Deep immutability | Reachable resources may have changing state. |
| A unique successor or linear use | A state can branch, and a value can be used more than once. |
| Typestate safety | The compiler does not automatically track which transition sequences the domain allows. |
| A durable history | Old states are not retained as a log automatically. |
| Performance | Costs depend on the implementation and workload. |

These boundaries are deliberate. The language can give the construction of the next state a defined meaning. The correctness of the larger system remains a separate question.

## Conclusion

A specialized language construct can be worthwhile even when a general-purpose construct could perform the same computation. It communicates an intention, rules out operations that do not fit it, and gives the compiler information it would otherwise lack. Successors apply that principle to state transitions in object-oriented programs.

Object-oriented programming grew out of a need to represent entities that persist and change over time. Their changes do not have to be implemented by changing a particular instance in place. Once we distinguish the entity’s identity, its state, and the object representing that state, we can keep a behavioral object model without mutating its instances.

The responsibility for a transition still lives with the object that knows what it means. It need not move into procedural or functional code maintained by the consumer. Meanwhile the choices about what counts as the current state, how competing transitions are coordinated, and what effects are allowed stay visible at the level where the program can make them.

Object-oriented programming without mutation is already possible. The more interesting question is what an object model must express for a transition to stand on its own as an architectural operation, rather than arise implicitly from a write to memory. Okkama’s successors are one answer.

## Further reading

[Modeling Payment State Transitions with Okkama Successors](../successors-payment-transitions/) takes one domain operation from a mutable model to a runnable successor, including tests and a storage boundary.

## References

1. Kristen Nygaard and Ole-Johan Dahl. [The Development of the SIMULA Languages](https://doi.org/10.1145/960118.808391). *History of Programming Languages*, 1978.
2. C. A. R. Hoare. [An Axiomatic Basis for Computer Programming](https://doi.org/10.1145/363235.363259). *Communications of the ACM*, 1969.
3. John Backus. [Can Programming Be Liberated from the von Neumann Style? A Functional Style and Its Algebra of Programs](https://doi.org/10.1145/359576.359579). *Communications of the ACM*, 1978.
4. Eric Evans. *Domain-Driven Design: Tackling Complexity in the Heart of Software*. Addison-Wesley, 2003.
5. Clojure. [Values and Change: Clojure’s Approach to Identity and State](https://clojure.org/about/state).
6. John C. Reynolds. [Separation Logic: A Logic for Shared Mutable Data Structures](https://doi.org/10.1109/LICS.2002.1029817). *LICS*, 2002.
7. Philip Wadler. [Linear Types Can Change the World!](https://homepages.inf.ed.ac.uk/wadler/topics/linear-logic.html). *Programming Concepts and Methods*, 1990.
8. Robert E. Strom and Shaula Yemini. [Typestate: A Programming Language Concept for Enhancing Software Reliability](https://research.ibm.com/publications/typestate-a-programming-language-concept-for-enhancing-software-reliability). *IEEE Transactions on Software Engineering*, 1986.
9. J. M. Lucassen and D. K. Gifford. [Polymorphic Effect Systems](https://doi.org/10.1145/73560.73564). *POPL*, 1988.
10. James R. Driscoll, Neil Sarnak, Daniel D. Sleator, and Robert E. Tarjan. [Making Data Structures Persistent](https://doi.org/10.1016/0022-0000(89)90034-2). *Journal of Computer and System Sciences*, 1989.
11. Chris Okasaki. *Purely Functional Data Structures*. Cambridge University Press, 1998.
12. William R. Cook. [On Understanding Data Abstraction, Revisited](https://doi.org/10.1145/1640089.1640133). *OOPSLA*, 2009.

### Language documentation

- [Okkama Language Reference for v0.7.2](https://github.com/Okkama-lang/okkama/blob/v0.7.2/docs/agents/language.md), §3.4 (successors and rebinding), §3.5 (roles), and §3.13 (caps).
- [Kotlin: Data classes](https://kotlinlang.org/docs/data-classes.html).
- [C#: The `with` expression](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/with-expression).
- [The Rust Reference: The `must_use` attribute](https://doc.rust-lang.org/reference/attributes/diagnostics.html#the-must_use-attribute).

