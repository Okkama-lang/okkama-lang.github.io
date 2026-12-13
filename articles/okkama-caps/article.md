# Beyond Getters: Separating an Object from Its Representation

*Information hiding, Elegant Objects, and explicit public views in Okkama*

## 1. The problem with invisible implementation details

Consider a seemingly innocent piece of Java code:

```java
public final class Account {
    private final long balance;
    private final long reserved;
    public Account(long balance, long reserved) {
        this.balance = balance;
        this.reserved = reserved;
    }
    public long getBalance() {
        return balance;
    }
    public long getReserved() {
        return reserved;
    }
}
```

The fields are private. The object is immutable. Its internal state cannot be modified directly. By conventional standards, this looks like encapsulation. Yet a client can do this:

```java
long available = account.getBalance() - account.getReserved();
boolean authorized = available >= paymentAmount;
```

The client now knows something about the internal model of an account: available funds are represented as the difference between two quantities. Suppose that tomorrow we introduce multiple categories of reservations, a credit facility, pending settlements, or an independently maintained available balance.

The object can change its implementation, but the assumptions made by its clients remain. The fields were private. The representation was not. This distinction is fundamental to object-oriented design, and it predates most contemporary discussions about object-oriented programming by several decades.

In this article, we will revisit that distinction, examine the position advocated by Elegant Objects, and introduce a mechanism in the Okkama programming language called a *cap*: a named, read-only projection of an object that separates its observable representation from its internal organization.

The central question is not whether objects should expose information. It is whether exposing information necessarily means exposing implementation.

## 2. A problem older than modern object-oriented programming

The origins of this discussion are neither Java nor the contemporary debate about getters and setters. They can be traced back to some of the foundations of software engineering.

### 1972 — David Parnas and information hiding

In his paper [On the Criteria To Be Used in Decomposing Systems into Modules](https://doi.org/10.1145/361598.361623), David Parnas challenged the conventional approach to modular decomposition. Rather than organizing modules primarily around the steps of an algorithm, he proposed organizing them around design decisions that might change.

A module should conceal such a decision from the rest of the system. For example, a module responsible for storing a collection should not require its clients to know whether the collection is implemented using an array, a linked structure, or another representation.

The important property is not that the implementation is inaccessible. It is that other components do not depend on it. This is the essence of information hiding. Applied to our account example, the question is not whether `balance` and `reserved` are declared private.

The question is whether their relationship has become somebody else's responsibility.

### 1974 — Barbara Liskov and abstract data types

Two years later, Barbara Liskov and Stephen Zilles published [Programming with Abstract Data Types](https://doi.org/10.1145/800233.807045). Their work established an approach in which programmers define abstractions in terms of their operations rather than their underlying representations.

A stack, for example, is understood through its operations. Whether it is implemented using an array or a linked list is a separate concern. The abstraction must remain meaningful when its representation changes.

This idea is particularly important because it demonstrates that information hiding does not require objects to behave exclusively through commands. A stack can report whether it is empty. A collection can report its size.

A monetary value can participate in a comparison. Providing information and preserving abstraction are not contradictory goals.

### From abstraction to object thinking

Later object-oriented design traditions put increasing emphasis on responsibilities, collaboration, and the distribution of behavior among objects. The responsibility-driven design approach developed by Rebecca Wirfs-Brock and her colleagues encouraged developers to think about what objects are responsible for rather than treating them primarily as collections of attributes.

David West's *Object Thinking*, published in 2004, further explored the conceptual distinction between behavioral objects and conventional data-centric software structures. The principle commonly known as *Tell, Don't Ask* expresses a related idea: when an object possesses the information required to make a domain decision, the decision should generally belong to that object.

However, it is not necessary to interpret this principle as a prohibition against all queries. In his 2013 article [Tell Don’t Ask](https://martinfowler.com/bliki/TellDontAsk.html), Martin Fowler explicitly warns that eliminating queries indiscriminately can produce unnecessarily convoluted designs.

This tension is where the modern discussion becomes interesting.

### Elegant Objects

In his 2014 article [Getters/Setters. Evil. Period.](https://www.yegor256.com/2014/09/16/getters-and-setters-are-evil.html), Yegor Bugayenko presents a considerably stricter position against accessors.

His subsequent *Elegant Objects* books organize this and other ideas into a coherent design philosophy. Many of its central concerns have recognizable historical precedents:

| Principle | Earlier intellectual tradition |
|--------|--------|
| Concealing implementation decisions | Information hiding |
| Defining abstractions through operations | Abstract data types |
| Objects as collaborating entities | Object thinking |
| Assigning behavior to the responsible object | Responsibility-driven design |
| Avoiding external manipulation of state | Encapsulation |
| Preferring composition over inheritance | Object-oriented design patterns |

Elegant Objects is valuable as a synthesis and a disciplined interpretation of these principles. But it should not be understood as the historical origin of them. Nor should the rejection of conventional getters be confused with the rejection of all observable information.

The latter distinction deserves more attention.

## 3. One problem, five approaches

Let us return to the bank account. We need to support three operations:

- Determine whether a payment can be authorized.
- Display accounting and available balances to an account holder.
- Provide account information to an external reporting system.

For simplicity, all monetary amounts are expressed as integer minor units in a single currency. The example omits concurrency, transaction isolation, overdraft policies, and other requirements of a production banking system.

These requirements deliberately combine behavior with legitimate information access. A design that supports authorization but cannot expose a balance is incomplete. A design that exposes balances but delegates every business decision to its clients is equally unsatisfactory.

### Approach 1: An object with getters

We have already seen the simplest implementation:

```java
public final class Account {
    private final long balance;
    private final long reserved;
    public Account(long balance, long reserved) {
        this.balance = balance;
        this.reserved = reserved;
    }
    public long getBalance() {
        return balance;
    }
    public long getReserved() {
        return reserved;
    }
}
```

The client calculates available funds:

```java
long available = account.getBalance() - account.getReserved();
```

The advantage is simplicity. The disadvantage is that clients can become responsible for interpreting the internal state of the account. Implementation knowledge escapes the object and is duplicated across its consumers.

Nevertheless, getters are not inherently incapable of abstraction. A well-designed getter such as `getAvailableBalance()` could compute its result without exposing the underlying fields. The problem is not the `get` prefix.

It is the accidental transformation of implementation details into public contracts.

### Approach 2: Data Transfer Objects

Another option is to separate the data from the object entirely:

```java
public record AccountData(long balance, long reserved) {
}
```

A service performs the calculation:

```java
public final class PaymentPolicy {
    public boolean permits(AccountData account, long amount) {
        return amount > 0 && account.balance() - account.reserved() >= amount;
    }
}
```

This can be a perfectly legitimate architecture. Data-oriented designs have advantages, particularly when dealing with serialization, message processing, batch transformations, and explicit application boundaries.

However, moving the data into a separate record does not automatically solve the representation problem. The policy still depends on the meaning and relationship of `balance` and `reserved`. A better transfer model might be:

```java
public record AccountSummary(long balance, long available) {
}
```

Here the transfer schema no longer has to match the internal account model. This distinction matters. A DTO can be either a careless copy of internal state or a deliberately designed external contract.

Only the former necessarily creates representation coupling. Furthermore, the original [Data Transfer Object](https://martinfowler.com/eaaCatalog/dataTransferObject.html) pattern described by Fowler addresses communication across process boundaries, particularly the cost of remote calls.

The contemporary use of the term is broader. A passive in-memory record is not automatically an instance of that original architectural pattern.

### Approach 3: A behavioral object

Instead of making clients interpret the data, we can make authorization a responsibility of the account:

```java
public final class Account {
    private final long balance;
    private final long reserved;
    public Account(long balance, long reserved) {
        this.balance = balance;
        this.reserved = reserved;
    }
    public boolean permits(long amount) {
        return amount > 0 && balance - reserved >= amount;
    }
    public long balance() {
        return balance;
    }
    public long available() {
        return balance - reserved;
    }
}
```

Authorization becomes:

```java
if (account.permits(paymentAmount)) {
    // Continue payment processing.
}
```

The account owns the decision. It also answers legitimate questions about its observable state. The client no longer needs to know whether the available amount is calculated, cached, or represented independently.

This is already a substantial improvement. It also demonstrates that conventional object-oriented languages can provide representation independence without introducing any new language feature. Okkama does not claim otherwise.

However, this design leaves two different categories of public access within the same method namespace:

- Operations expressing domain behavior.
- Projections describing observable state.

For a small object, this is rarely a serious problem. As the object grows, its public interface may accumulate methods intended for unrelated consumers: user interfaces, persistence adapters, audit systems, reporting tools, and domain collaborators.

The distinction between what an object does and how it may be observed remains implicit.

### Approach 4: An Elegant Objects interpretation

A stricter behavioral interpretation might move the amount, balance, and payment request into their own abstractions. For the display requirement, an object could interact with a destination:

```java
public interface AccountDisplay {
    void show(long balance, long available);
}
```

```java
public final class Account {
    private final long balance;
    private final long reserved;
    public Account(long balance, long reserved) {
        this.balance = balance;
        this.reserved = reserved;
    }
    public boolean permits(long amount) {
        return amount > 0 && balance - reserved >= amount;
    }
    public void displayOn(AccountDisplay display) {
        display.show(balance, balance - reserved);
    }
}
```

The caller tells the account to perform an operation:

```java
account.displayOn(screen);
```

No individual getter is required. The account remains responsible for interpreting its own representation. This example is one possible application of Elegant Objects principles, not a claim that the philosophy mandates this exact implementation.

The design has a genuine advantage: knowledge of how balances are derived remains inside the account. But there is also a trade-off. The account must now know a display-oriented abstraction. Additional consumers might motivate further collaboration interfaces:

```java
account.displayOn(screen);
account.describeTo(report);
account.writeTo(exporter);
```

These interfaces can be generalized, composed, or kept entirely outside the account through other object designs. Nevertheless, a strict rejection of observational access can encourage developers to express otherwise straightforward information exchange as behavior.

Sometimes that behavior is meaningful. Sometimes it is merely a mechanism for transferring two integers without calling them getters. The question is whether a programming language can express such observational access directly without making it indistinguishable from the object's behavioral interface.

## 4. A necessary distinction: this is not automatically Active Record

Before introducing caps, it is worth clarifying a common architectural confusion. An object that contains both data and behavior is not necessarily an Active Record. Neither is an object that knows how to present itself.

Martin Fowler defines [Active Record](https://martinfowler.com/eaaCatalog/activeRecord.html) as a persistence pattern in which an object represents database data and takes responsibility for its own database access, alongside domain behavior.

For example:

```java
account.save();
account.delete();
```

An API such as this may indicate Active Record when the account itself encapsulates persistence operations associated with its database representation. In contrast:

```java
account.displayOn(screen);
```

is not Active Record merely because the account participates in its own presentation. These are separate architectural dimensions.

| Pattern or concept | Primary responsibility |
|--------|--------|
| DTO | Transferring information across a boundary |
| Value Object | Representing a concept through its value |
| Domain Model | Expressing domain concepts and behavior |
| Active Record | Combining domain objects with their persistence access |
| Data Mapper | Separating domain objects from database representation |
| Presenter | Preparing information for presentation |
| Cap | Exposing a named observational contract |

An Elegant Objects implementation can use Active Record, but it does not logically require it. The risk is more general: when every possible interaction must become behavior belonging to the object, responsibilities unrelated to the object's domain may gradually accumulate inside it.

That is a responsibility-allocation problem, not necessarily an Active Record problem. For persistence-heavy systems, [Data Mapper](https://martinfowler.com/eaaCatalog/dataMapper.html) provides an established alternative in which domain objects need not know the database schema or even the existence of a database.

Caps address another part of the design space: how an object exposes selected information to its consumers. They are orthogonal to persistence architecture.

## 5. Okkama: making observation explicit

Okkama is a statically typed object-oriented programming language built around immutable object fields, composition, explicit contracts, and the absence of class inheritance. Its object model distinguishes between an object's behavior and a particular way of observing it.

The fifth approach uses a language construct called a *cap*. A cap is not simply another naming convention for getters. It is a named, typed, read-only projection whose definition belongs to the object.

Consider the following implementation:

```typescript okkama
module accounts;

object Account {
    has balance, reserved is int;

    Account(:balance, :reserved);

    permits(amount is int) is bool {
        amount > 0 && balance - reserved >= amount;
    }
    cap Summary {
        balance is int {
            balance;
        }
        available is int {
            balance - reserved;
        }
    }
}
```

The account provides two distinct interfaces. Its behavioral interface answers a domain question:

```typescript okkama
account.permits(2500);
```

Its observational interface describes the information it chooses to expose:

```typescript okkama
let summary = account::Summary;
```

The projection has its own nominal type:

```typescript okkama
let summary is Account::Summary = account::Summary;
```

Individual members are accessed using the cap access operator:

```typescript okkama
summary::balance;
summary::available;
```

The distinction is visible in the syntax itself. `account.permits(2500)` invokes behavior. `account::Summary` acquires a view. `summary::available` observes information through that view.

![Account’s private fields feed two public surfaces: the permits action and the Summary cap.](diagram-20.svg)

Behavior and observation are separate public surfaces over the same private representation. The behavioral object is not replaced with a passive record. Nor is the observational requirement disguised as an unrelated behavioral operation.

Both become explicit parts of the object model.

## 6. The cap is a contract, not a field list

A particularly important property of caps is that their members do not need to correspond directly to stored fields. Consider this definition again:

```typescript okkama
cap Summary {
    balance is int {
        balance;
    }
    available is int {
        balance - reserved;
    }
}
```

The object has no field called `available`. Nevertheless, its public representation contains one. Conversely, the object has a field called `reserved`, but its public summary does not expose it. The correspondence between internal and external representations is deliberately incomplete.

This is not an incidental property. It is the purpose of the construct. A cap describes a selected interpretation of an object, expressed in terms of information that consumers are permitted to observe.

The internal model can be richer, simpler, differently organized, or entirely unrelated in structure to that interpretation.

### Passing a view instead of an object

Consider a consumer responsible for producing a textual account summary:

```typescript okkama
object Statement {

    Statement();

    text(summary is Account::Summary) is string {
        "Balance: " + summary::balance.string() + ", available: " + summary::available.string();
    }
}
```

The `Statement` object does not receive an account. It receives its summary.

```typescript okkama
let account = Account(balance: 10000, reserved: 3000);
let statement = Statement().text(account::Summary);
```

The consumer has no account reference through this parameter with which to invoke the account's behavioral operations. Its dependency is narrower by construction. In Java, a comparable boundary could be implemented using a dedicated interface, an immutable projection record, or an adapter.

In Okkama, the observational boundary is a native language concept, rather than a convention expressed through additional general-purpose classes.

## 7. Refactoring the internal model

An abstraction is only as useful as its ability to survive change. Let us change the representation of our account. Initially, we maintained two quantities:

```typescript okkama
has balance, reserved is int;
```

Available funds were derived from them:

```typescript okkama
balance - reserved;
```

Imagine that a new accounting subsystem delivers available funds and restricted funds separately. We decide to represent the account using those quantities instead. The complete object becomes:

```typescript okkama
module accounts;

object Account {
    has spendable, restricted is int;

    Account(:spendable, :restricted);

    permits(amount is int) is bool {
        amount > 0 && spendable >= amount;
    }
    cap Summary {
        balance is int {
            spendable + restricted;
        }
        available is int {
            spendable;
        }
    }
}
```

The representation has changed. The authorization logic has changed. The way we construct an account has changed. The public summary has not. Two different internal representations produce the same observable contract.

The original consumer remains unchanged:

```typescript okkama
object Statement {

    Statement();

    text(summary is Account::Summary) is string {
        "Balance: " + summary::balance.string() + ", available: " + summary::available.string();
    }
}
```

We only need to adjust the construction boundary:

```typescript okkama
let account = Account(spendable: 7000, restricted: 3000);
let statement = Statement().text(account::Summary);
```

The observable result remains:

```text
Balance: 10000, available: 7000
```

This is a simple example of representation independence. Formally, the two internal representations are related by the following transformation:

```text
spendable = balance − reserved
restricted = reserved
```

The original projection is `P₁(b, r) = (b, b − r)`. The refactored projection is `P₂(s, r) = (s + r, s)`. Substituting the transformation gives:

```text
P₂(b − r, r) = (b, b − r) = P₁(b, r)
```

Under the assumptions of our example, both implementations expose equivalent observable values.

The contract is stable even though the implementation is not.

### What exactly remains compatible?

| Component | Changed? |
|--------|--------|
| Internal fields | Yes |
| Internal representation | Yes |
| Constructor parameters | Yes |
| Authorization implementation | Yes |
| Authorization signature | No |
| Cap name | No |
| Cap member names and types | No |
| Cap member semantics | No |
| Consumers of the cap | No |

This is an important qualification. Caps do not make every change to an object backward-compatible. A public constructor is also part of an object's contract. Clients constructing the object directly must adapt if that constructor changes.

In a larger system, construction can be isolated behind a stable factory, repository, or composition boundary. Caps protect consumers of the projection, not every conceivable consumer of the object.

## 8. Testing the observational contract

The stability of a cap is not just a matter of retaining field names. Its semantics must also remain stable. A cap whose `balance` member suddenly changes from accounting balance to available balance is incompatible even if its name and type remain identical.

A contract test makes that expectation explicit. For the refactored implementation:

```typescript okkama
test "account summary preserves accounting semantics" {
    let account = Account(spendable: 7000, restricted: 3000);
    let summary = account::Summary;
    test.is(summary::balance, 10000);
    test.is(summary::available, 7000);
    test.ok(account.permits(7000));
    test.ok(!account.permits(7001));
}
```

The construction fixture changes alongside the representation. The observable assertions remain the same. This is the appropriate level at which to test representation independence: not by asserting which fields exist, but by asserting what the public contract means.

The type system can protect the shape of that contract. Tests and specifications must protect its meaning.

## 9. Multiple representations of the same object

An object does not necessarily have one canonical public representation. Different consumers may need different information. A customer-facing interface may need the accounting balance and available funds.

An administrative tool may also need to observe restricted funds. Okkama can express these views independently:

```typescript okkama
object Account {
    has spendable, restricted is int;

    Account(:spendable, :restricted);

    permits(amount is int) is bool {
        amount > 0 && spendable >= amount;
    }
    cap Summary {
        balance is int {
            spendable + restricted;
        }
        available is int {
            spendable;
        }
    }
    cap Accounting {
        posted is int {
            spendable + restricted;
        }
        restricted is int {
            restricted;
        }
    }
}
```

The views have different types:

```typescript okkama
let summary is Account::Summary = account::Summary;
let accounting is Account::Accounting = account::Accounting;
```

A consumer of `Account::Summary` is not automatically a consumer of `Account::Accounting`.

![One Account exposes two cap types: Summary for the customer dashboard and Accounting for the accounting service.](diagram-33.svg)

This resembles the motivation behind the Interface Segregation Principle, applied specifically to observation. Instead of requiring every consumer to depend on the complete public object, we provide a smaller representation appropriate to its responsibilities.

However, these views are not security policies. If a consumer possesses the original account object and its caps are accessible, the existence of separate cap types does not by itself establish authorization rules.

The distinction is about the interface available through a given reference. Application-level access control remains a separate responsibility.

## 10. Why caps are not just syntactic sugar for getters

An obvious objection is that most of this can be implemented in existing languages. That objection is correct. We can introduce a Java interface:

```java
public interface AccountSummary {
    long balance();
    long available();
}
```

We can return a projection:

```java
AccountSummary summary = account.summary();
```

We can implement the projection using a dedicated object, an immutable record, or an adapter. We can enforce conventions through code reviews and static analysis. None of the underlying abstraction principles requires Okkama.

The interesting difference is what the language recognizes as a distinct construct. A conventional method is general-purpose. It may represent an observation, a computation, a command, resource acquisition, or an interaction with another object.

A cap member has a narrower purpose. According to Okkama's language reference and style guide:

- A cap is a named, typed, read-only view.
- Its members can derive values from the owner's private state.
- A cap body has no `self` and cannot invoke the owner's actions.
- The intended style is to expose scalar values already available or inexpensive to derive, leaving substantial work to actions.
- Caps do not define equality.

The language reference specifies the construct and its restrictions. The style guide adds design discipline that is not necessarily enforced by the compiler. Okkama does not ban getter-like actions. This combination makes the intention more explicit than a general-purpose method or a naming convention.

It also explains why caps should not replace ordinary actions. A cap is a deliberately restricted abstraction for a deliberately restricted problem.

## 11. Caps, DTOs, and persistence can coexist

A cap does not eliminate the need for Data Transfer Objects. Suppose the account summary must cross a network boundary. We still need to decide:

- How the values are serialized.
- Which external schema is supported.
- How the schema is versioned.
- Which consumers are authorized to receive it.
- How compatibility with older clients is maintained.

A cap gives us the observational input to that process. It does not, merely by existing, define a wire protocol.

> Domain object → typed cap → transport adapter / DTO → network consumer The same reasoning applies to persistence. An account can expose suitable information to a persistence adapter while leaving database communication outside its domain behavior.

This architecture is compatible with Data Mapper. But a public observational cap should not automatically be treated as a complete persistence representation. A persistence mechanism may need additional internal information to reconstruct the object faithfully.

The public representation, the domain representation, the database representation, and the transport representation are separate concerns. Sometimes their structures coincide. They should not be assumed to coincide by default.

## 12. When not to use a cap

Caps introduce a useful distinction, but they also introduce another design decision. Used carelessly, they can recreate the exact problems they were intended to solve.

### Do not expose implementation details under another name

Consider:

```typescript okkama
cap Internals {
    balance is int {
        balance;
    }
    reserved is int {
        reserved;
    }
}
```

If every caller acquires this cap and implements authorization independently, we have recovered the getter-based architecture from our first example. The syntax is different. The coupling is the same.

A cap is valuable only when its contract is designed at the appropriate level of abstraction.

### Do not relocate domain decisions into consumers

An account's available balance is legitimate information. But this does not mean authorization should be implemented as:

```typescript okkama
let permitted = account::Summary::available >= amount;
```

The consumer might forget restrictions relating to the account status, transaction limits, or other authorization rules. The appropriate interface remains:

```typescript okkama
account.permits(amount);
```

Observation and decision-making are different responsibilities. A cap can expose the information associated with a decision without transferring ownership of that decision.

### Do not turn caps into computational pipelines

A cap should not become a hidden mechanism for performing database queries, network calls, complex aggregations, or expensive domain calculations. Those operations belong to behavioral interfaces.

A cap may contain a derived value, but its purpose is projection rather than general-purpose execution. This distinction also makes the cost and intent of an operation easier to reason about, although the presence of a cap alone is not a formal complexity guarantee.

### Do not confuse caps with polymorphic behavioral contracts

In the example, `Account::Summary` is associated with the nominal type `Account`. A similarly shaped cap belonging to another object type should not be assumed interchangeable merely because its members have identical names and types.

When consumers require interchangeable implementations, a role or an appropriate adapter may be the better abstraction. Caps are not a universal replacement for interfaces.

### Do not confuse caps with security capabilities

Despite the name, a cap should not automatically be interpreted as a complete implementation of the object-capability security model. Restricting a consumer to a read-only observational interface is useful for reducing dependencies.

A comprehensive security model requires additional guarantees concerning authority, reference acquisition, delegation, and access to other resources. Caps should be understood according to the semantics actually provided by Okkama, not by analogy with a broader security model.

### Do not promise unlimited representation independence

Even when the cap's shape remains stable, an implementation change can alter:

- Observable values.
- Performance characteristics.
- Failure behavior.
- Domain invariants.
- Construction requirements.
- Persistence compatibility.

The compiler cannot prove semantic equivalence between arbitrary implementations merely because both declare the same cap. Representation independence remains a design property. Caps provide a mechanism that helps establish and maintain it.

## 13. Comparing the approaches

| Property | Field getters | DTO | Behavioral object | Strict behavioral interpretation | Okkama cap |
|--------|--------|--------|--------|--------|--------|
| Supports direct observation | Yes | Yes | Yes | Often indirect | Yes |
| Can hide internal representation | Yes, if designed carefully | Yes, if independently modeled | Yes | Yes | Yes |
| Keeps domain behavior in the object | Not guaranteed | Usually external | Yes | Yes | Compatible |
| Named observational contract | Requires additional design | Yes | Requires additional design | Optional | Native |
| Restricted observational construct | No | Record-dependent | No | No | Yes |
| Suitable as a wire format | Not inherently | Yes | Not inherently | Not inherently | Not inherently |
| Requires persistence responsibilities | No | No | No | No | No |

The approaches are not mutually exclusive. A system may contain behavioral domain objects, immutable value objects, caps for local observation, DTOs for transport, and Data Mappers for persistence.

The goal is not to find one construct that replaces every other architectural pattern. The goal is to give each responsibility an appropriate home.

## 14. Conclusion: encapsulation is not secrecy

There is a temptation in object-oriented design to equate encapsulation with the absence of observable state. But an object that cannot communicate meaningful information is not necessarily better encapsulated.

It may simply be more difficult to collaborate with. The early work on information hiding offers a more useful criterion: clients should not depend on implementation decisions that the object ought to be free to change.

Elegant Objects brings renewed attention to that principle through its rejection of passive objects and indiscriminate accessors. Okkama explores a related but slightly different direction. Rather than forcing every interaction into the category of behavior, it distinguishes behavior from observation at the language level.

An object can answer domain questions. It can participate in collaborations. It can preserve its invariants. And it can expose meaningful information through a deliberately defined contract without making its private structure public.

That contract is a cap. The idea is not that objects should reveal everything. Nor is it that objects should reveal nothing. **An object should reveal what it means, not how it is built.**

## References and further reading

### Historical foundations

1. David L. Parnas (1972), [On the Criteria To Be Used in Decomposing Systems into Modules](https://doi.org/10.1145/361598.361623), *Communications of the ACM*, 15(12), 1053–1058.
2. Barbara H. Liskov and Stephen N. Zilles (1974), [Programming with Abstract Data Types](https://doi.org/10.1145/800233.807045), *Proceedings of the ACM SIGPLAN Symposium on Very High Level Languages*, 50–59.
3. Barbara H. Liskov and Stephen N. Zilles (1975), [Specification Techniques for Data Abstractions](https://research.ibm.com/publications/specification-techniques-for-data-abstractions--1), *International Conference on Reliable Software*.
4. Rebecca Wirfs-Brock, Brian Wilkerson, and Lauren Wiener (1990), *Designing Object-Oriented Software*. Prentice Hall.
5. Erich Gamma, Richard Helm, Ralph Johnson, and John Vlissides (1994), *Design Patterns: Elements of Reusable Object-Oriented Software*. Addison-Wesley.
6. David West (2004), *Object Thinking*. Microsoft Press.

### Object-oriented design and architectural patterns

- Martin Fowler (2002), *Patterns of Enterprise Application Architecture*: [Active Record](https://martinfowler.com/eaaCatalog/activeRecord.html), [Data Transfer Object](https://martinfowler.com/eaaCatalog/dataTransferObject.html), [Data Mapper](https://martinfowler.com/eaaCatalog/dataMapper.html).
- Martin Fowler (2013), [Tell Don’t Ask](https://martinfowler.com/bliki/TellDontAsk.html).
- Yegor Bugayenko (2014), [Getters/Setters. Evil. Period.](https://www.yegor256.com/2014/09/16/getters-and-setters-are-evil.html).
- Yegor Bugayenko (2016), *Elegant Objects*, Volume 1.

### Okkama documentation

- [Language reference: §3.13, Caps](https://github.com/Okkama-lang/okkama/blob/v0.6.10/docs/agents/language.md#313-caps).
- [Style guide (draft): §1.5, When callers must see parts, grant a cap](https://github.com/Okkama-lang/okkama/blob/v0.6.10/docs/agents/style.md#15-when-callers-must-see-parts-grant-a-cap-review).
- [Okkama source code and documentation](https://github.com/Okkama-lang/okkama).
