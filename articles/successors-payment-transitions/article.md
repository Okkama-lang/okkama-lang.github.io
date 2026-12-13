# Modeling Payment State Transitions with Okkama Successors

## The problem

A shopper pays €100. The payment processor authorizes the full amount, but the merchant captures it in installments, perhaps as items ship. This is called a *partial capture*.

Our `Payment` object has four rules to enforce:

- Each capture must be for a positive amount.
- Total captures must not exceed the authorization.
- Each successful capture increments the operation count.
- Each successful capture advances the payment revision.

We'll use integer minor units throughout. Assume we already have a valid authorization. This article models the payment in our application; it doesn't implement the conversation with a payment gateway.

## The mutable version

A conventional object-oriented version might look like this:

```java
public void capture(long amount) {
    if (amount <= 0) {
        throw new InvalidAmountException();
    }

    if (amount > authorizedAmount - capturedAmount) {
        throw new InsufficientFundsException();
    }

    capturedAmount += amount;
    captureCount++;
    version++;
}
```

There's nothing wrong with this division of responsibility. The object checks whether it can capture the amount and decides what to change. Its caller doesn't need to know which fields are involved.

Now try this:

```java
Payment payment = new Payment(10000);

Payment original = payment;

payment.capture(3000);
```

What does `original` represent after the capture? Despite its name, it no longer represents the original payment state. Both names point to the same object, and that object has changed.

If we need the original state for an audit or a comparison, we have to save it first. And when a mutable object is shared across threads without appropriate synchronization and safe publication, another thread can potentially see a mixture of old and new field values.

Both problems have established solutions. Let's see what changes if we organize the object differently.

## An immutable payment

Instead of changing an existing instance, let `captured` return the next payment state. In Java, we could write it like this:

```java
public Payment captured(long amount) {
    if (amount <= 0) {
        throw new InvalidAmountException();
    }

    if (amount > authorizedAmount - capturedAmount) {
        throw new InsufficientFundsException();
    }

    return new Payment(
        id,
        authorizedAmount,
        capturedAmount + amount,
        captureCount + 1,
        version + 1
    );
}
```

The original is untouched. The operation still belongs to `Payment`, which enforces the rules instead of handing the decision to its caller.

Two details are easy to miss. First, the constructor call has to carry forward the fields that don't change: the payment ID and the authorized amount. Second, the following is legal Java:

```java
payment.captured(3000);
```

The method runs and the result is discarded. A caller who reads it as a mutating operation could walk away believing the payment has been updated. These two details are what successors address.

## A successor in Okkama

Here is the same payment in Okkama:

```typescript okkama
enum PaymentError is Error = (
    invalid_amount,
    insufficient_funds
);

object Payment {
    has id is int;
    has authorized_amount is int;
    has captured_amount is int = 0;
    has capture_count is int = 0;
    has version is int = 0;

    Payment(:id, :authorized_amount);

    captured(amount is int) is ^Payment {
        confirm amount > 0
            else throw PaymentError.invalid_amount;

        confirm captured_amount + amount <= authorized_amount
            else throw PaymentError.insufficient_funds;

        ^captured_amount = captured_amount + amount;
        ^capture_count = capture_count + 1;
        ^version = version + 1;
    }

    cap Statement {
        payment_id is int { id; }
        authorized is int { authorized_amount; }
        captured is int { captured_amount; }

        remaining is int {
            authorized_amount - captured_amount;
        }

        captures is int { capture_count; }
        revision is int { version; }
    }
}
```

Look at the action's signature:

```typescript okkama
captured(amount is int) is ^Payment
```

The caret marks a successor. An ordinary action returning `Payment` has to obtain that object some other way. A successor starts from its receiver and declares what changes.

```typescript okkama
^captured_amount = captured_amount + amount;
```

That line doesn't assign into the existing payment. It gives the new payment its `captured_amount`. Fields without a staged replacement retain their original values. The body can therefore list just the effects of the domain operation:

```typescript okkama
^captured_amount = captured_amount + amount;
^capture_count = capture_count + 1;
^version = version + 1;
```

Neither the ID nor the authorized amount needs to appear in that list. The language takes care of carrying them forward.

## Two partial captures

Let's capture €30 and then €45:

```typescript okkama
let initial = Payment(
    id: 42,
    authorized_amount: 10000
);

let first = initial.captured(3000);
let second = first.captured(4500);
```

We now have three states of the same payment.

| State | Authorized | Captured | Remaining | Captures | Revision |
|---|---:|---:|---:|---:|---:|
| initial | 10000 | 0 | 10000 | 0 | 0 |
| first | 10000 | 3000 | 7000 | 1 | 1 |
| second | 10000 | 7500 | 2500 | 2 | 2 |

Building `second` doesn't change either `initial` or `first`. If we kept those values, we can still inspect them. That makes it straightforward to compare states, prepare an audit entry, or calculate what changed.

## Observing a transition

Suppose we need the difference in captured funds between two states. With a mutable object, we would have had to save the earlier information before calling `capture`. Here, both objects already exist. A cap lets us give the comparison code only the view it needs.

```typescript okkama
object CaptureAudit {
    CaptureAudit();

    difference(
        before is Payment::Statement,
        after is Payment::Statement
    ) is int {
        confirm before::payment_id == after::payment_id;
        confirm before::revision <= after::revision;

        after::captured - before::captured;
    }
}
```

The caller passes two statements:

```typescript okkama
let difference = CaptureAudit().difference(
    initial::Statement,
    second::Statement
);
```

The result is `7500`. We didn't make an extra copy of the original payment or save its fields by hand. And `CaptureAudit` receives a `Payment::Statement`, not a `Payment`: it cannot invoke the owner's `captured()` action through the cap.

The two features address different concerns. Successors give us separate states. Caps let us choose what the observer can see. This example compares two snapshots; it isn't an audit log and doesn't prove how one state descended from the other, especially if two transitions branched from the same revision.

## What changes together

A capture changes three fields:

```text
captured_amount
capture_count
version
```

Reads inside the successor still see the receiver's old state. If the payment starts here:

```text
captured_amount = 3000
capture_count   = 1
version         = 1
```

then a capture of 4500 stages these values:

```text
^captured_amount = 3000 + 4500
^capture_count   = 1 + 1
^version         = 1 + 1
```

The caller gets the completed next state:

```text
captured_amount = 7500
capture_count   = 2
version         = 2
```

It never receives an intermediate payment whose total has advanced but whose revision hasn't. Now try to capture more than the remaining authorization:

```typescript okkama
let failed = second.captured(5000);
let statement = failed::Statement;
```

The action throws `PaymentError.insufficient_funds`. No successor is returned, and `second` is unchanged.

This is not an ACID transaction. If the action had already sent a request to a payment gateway, throwing an error would not undo that request. In this example the successor models the transition; it doesn't move money.

## You can't throw away a successor by accident

Okkama rejects this:

```typescript okkama
let payment = Payment(
    id: 42,
    authorized_amount: 10000
);

payment.captured(3000);
```

The compiler knows the call constructs a next state. The result has to be used. You can bind it for later use:

```typescript okkama
let updated = payment.captured(3000);
```

You can pass it to the next component:

```typescript okkama
repository.save(payment.captured(3000));
```

Or feed it into another transition:

```typescript okkama
let updated = payment
    .captured(3000)
    .captured(4500);
```

A local binding by itself is not enough if it can leave scope without being consumed. But the rule doesn't prove you used the right version for every subsequent operation. For example, the following code observes the updated statement and then saves the original payment:

```typescript okkama
let updated = payment.captured(3000);
let statement = updated::Statement;
Stdout().writeln(statement::captured);

repository.save(payment);
```

The result was used. The compiler still has no way to know whether saving the old state was intentional. Successors catch discarded results; the domain and application still decide what to publish.

## Applying a sequence of captures

We don't always need to retain every intermediate payment. If a series of amounts is ready to apply, each step can use the result of the previous one:

```typescript okkama
let payment = [3000, 4500, 1000].reduce(
    Payment(id: 42, authorized_amount: 10000)
) -> current, amount {
    current.captured(amount);
};
```

An ordinary loop also works:

```typescript okkama
let payment = Payment(
    id: 42,
    authorized_amount: 10000
);

for [3000, 4500, 1000] -> amount {
    payment = payment.captured(amount);
}
```

The assignment here is a *rebind*. The local name `payment` now refers to the new value. Any code that retained a previous payment still has that prior state.

Both forms arrive at the same statement:

```text
authorized = 10000
captured   = 8500
remaining  = 1500
captures   = 3
revision   = 3
```

The loop reads like sequential code without relying on a mutable payment object.

## Adding fields without rewriting every transition

Suppose payments grow three more fields:

```typescript okkama
has merchant_id is int;
has currency is string;
has external_reference is string;
```

A manual copy constructor approach makes us revisit every operation that builds the next payment. Captures are only the start: a mature system might also void an authorization, issue a refund, or record settlement.

The successor needn't change:

```typescript okkama
captured(amount is int) is ^Payment {
    confirm amount > 0
        else throw PaymentError.invalid_amount;

    confirm captured_amount + amount <= authorized_amount
        else throw PaymentError.insufficient_funds;

    ^captured_amount = captured_amount + amount;
    ^capture_count = capture_count + 1;
    ^version = version + 1;
}
```

The three new fields carry forward automatically. We still have to update the constructor and any code that creates the initial object. And if a new field changes on capture, adding that rule is our responsibility. What disappears is the mechanical copying of fields that the action doesn't care about. That matters as a long-lived domain model gets larger.

## Testing transitions

With independent values, a test can verify both the new result and the unchanged original:

```typescript okkama
test "partial capture preserves original state" {
    let original = Payment(
        id: 42,
        authorized_amount: 10000
    );

    let updated = original.captured(3000);

    let before = original::Statement;
    let after = updated::Statement;

    test.is(before::captured, 0);
    test.is(before::remaining, 10000);
    test.is(before::revision, 0);

    test.is(after::captured, 3000);
    test.is(after::remaining, 7000);
    test.is(after::captures, 1);
    test.is(after::revision, 1);

    test.is(after::payment_id, before::payment_id);
}
```

Now test two captures in a row:

```typescript okkama
test "multiple partial captures" {
    let initial = Payment(
        id: 42,
        authorized_amount: 10000
    );

    let updated = initial
        .captured(3000)
        .captured(4500);

    let statement = updated::Statement;

    test.is(statement::captured, 7500);
    test.is(statement::remaining, 2500);
    test.is(statement::captures, 2);
    test.is(statement::revision, 2);
}
```

Finally, verify that a capture over the available amount fails without changing the payment we started from:

```typescript okkama
test "capture exceeding authorization is refused" {
    let payment = Payment(
        id: 42,
        authorized_amount: 10000
    ).captured(7500);

    let refused = test.throws(PaymentError) {
        let rejected = payment.captured(5000);
        let statement = rejected::Statement;
        statement::captured;
    };
    test.is(refused, PaymentError.insufficient_funds);

    let statement = payment::Statement;

    test.is(statement::captured, 7500);
    test.is(statement::remaining, 2500);
    test.is(statement::revision, 1);
}
```

No database, gateway, or coordination infrastructure is needed for these tests. That's possible because this particular object does no external work, not because a successor makes arbitrary code pure.

## When two callers start from the same payment

So far the captures have been sequential. What if two requests arrive at nearly the same time and both callers read the same starting state?

```typescript okkama
let payment = Payment(
    id: 42,
    authorized_amount: 10000
);

let first = payment.captured(7000);
let second = payment.captured(6000);

let first_statement = first::Statement;
let second_statement = second::Statement;
```

Both candidates pass the check against a balance of 10000. Both are at revision 1:

```text
              Payment #42
              captured = 0
              version  = 0
                    |
             +------+------+
             |             |
            7000          6000
             |             |
             v             v
      captured = 7000  captured = 6000
      version  = 1     version  = 1
```

The proposed captures add up to 13000. The objects are immutable, but somebody still needs to decide which state becomes current. One option is optimistic locking in the database:

```sql
UPDATE payments
SET captured_amount = :captured_amount,
    capture_count = :capture_count,
    version = :new_version
WHERE id = :id
  AND version = :expected_version;
```

Both callers write with an expected revision of zero. One changes the row; the other's update affects zero rows. The second caller can reload the payment and re-evaluate a domain-only transition. If the 7000 capture was saved first, the next attempt is refused:

```text
7000 + 6000 > 10000
```

The successor doesn't change. It decides whether a transition is allowed on a given payment; the application and persistence layers decide which transition wins. In a real payment system, you also need a plan for reserving funds, idempotency, ambiguous gateway responses, and reconciliation. A version check can't prevent duplicate external captures if both requests have already been sent.

## Composing transitions

A payment may be part of a larger `Order`:

```typescript okkama
object Order {
    has id is int;
    has payment is Payment;

    Order(:id, :payment);

    payment_captured(amount is int) is ^Order {
        ^payment = payment.captured(amount);
    }
}
```

The order delegates the capture to the payment and incorporates the resulting payment into the next order. Neither original instance changes. Within a small aggregate, composing transitions this way is natural.

The cost appears in deep object graphs:

```text
Order
  └── Payment
        └── CaptureHistory
```

If `CaptureHistory` changes, we need a new `Payment` that points to it and a new `Order` that points to that payment. Across many levels, explicitly propagating the change can take quite a bit of code. That's a real design cost and a useful signal when choosing aggregate boundaries.

## What to watch for

**You have to pass the new state on.** A component holding a previous payment won't see a new one automatically. Instead of relying on updates through a shared reference, the application has to manage which revision it works with.

**There may be allocation costs.** A successor doesn't require a deep copy of every value it contains. Unchanged parts can be shared. The actual cost depends on the object, the lifetime of its states, and the runtime.

**The business rules are still yours.** Forget to increment `version` or write the wrong condition for a capture, and the compiler won't infer what you intended. The construct tells Okkama how to build a next state, not whether your domain model is correct.

## Dividing the responsibility

| Property | Who is responsible? |
|---|---|
| Keeping the original instance unchanged | The language |
| Carrying forward fields the action doesn't replace | The language |
| Reading old field values while calculating new ones | The language |
| Leaving the original intact if the successor throws | The language |
| Requiring the result to be used | The language |
| Checking the remaining authorization | The developer |
| Advancing the payment revision correctly | The developer |
| Choosing the current state | The system architecture |
| Coordinating competing operations | The system architecture |
| Reconciling with the payment gateway | The system architecture |

## Conclusion

You can solve this problem with ordinary immutable Java objects, Kotlin's copy mechanisms, or C# `with` expressions. Okkama gives a state transition a recognizable place in the object interface:

```typescript okkama
captured(amount is int) is ^Payment
```

The declaration tells the caller they're getting the next state, and the language won't let them accidentally discard it. Inside the action, the code says what the capture changes:

```typescript okkama
^captured_amount = captured_amount + amount;
^capture_count = capture_count + 1;
^version = version + 1;
```

`Payment` still sets the rules and hides its representation. The caller asks it to capture an amount rather than taking its fields apart and rebuilding it. That's the practical value of successors: write what the operation changes, and let the language carry the rest forward.

## Further reading

- [Identity, State, and Mutation: Rethinking the Object Model](../successors-object-model/) looks at the historical and architectural case for successors.
- [Caps in Okkama: Semantics, Guarantees, and Trade-offs](../caps-semantics/) explains the public views used for the statement.
- [Okkama Language Reference §3.4: Successors and rebinding](https://github.com/Okkama-lang/okkama/blob/v0.7.2/docs/agents/language.md#34-successors-and-rebinding) documents the syntax and its guarantees.

