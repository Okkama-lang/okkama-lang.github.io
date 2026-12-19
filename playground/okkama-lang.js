// Okkama highlighting for the playground: a CodeMirror stream tokenizer that follows the VS Code extension's
// TextMate grammar (okkama-new: vscode-okkama/syntaxes/okkama.tmLanguage.json) rule by rule: fenced raw strings,
// comments, strings and escapes, numbers and versions, declarations (module, object, role, enum, native, hidden,
// once, cap), keywords by group, test assertions, enum cases, types, removed syntax, calls, operators, and regex
// literals (m/…/, s/…/…/, their brace forms after =~ and !~, and qr/…/ anywhere) with their escapes, classes,
// groups, quantifiers, anchors and the replacement's $N.
// The same tokenizer colours static text (hover, Format, Expected) through highlightInto().

import { StringStream } from './vendor/codemirror.min.js';

const CONTROL = new Set(['if', 'else', 'match', 'case', 'for', 'loop', 'next', 'last', 'try', 'catch', 'confirm',
  'throw', 'panic', 'defer', 'return', 'await', 'spawn']);
const DECLARATION = new Set(['module', 'import', 'take', 'as', 'native', 'object', 'role', 'does', 'enum', 'has', 'is',
  'test', 'fake', 'destroy', 'let', 'const', 'cap']);
const PRIMITIVE = new Set(['int', 'float', 'rat', 'decimal', 'string', 'char', 'bool', 'byte', 'number', 'any', 'void']);
const BUILTIN_TYPE = new Set(['Maybe', 'Presence', 'Error', 'NativeFailure']);
const RESERVED = new Set(['isa', 'super', 'abstract', 'protected', 'null', 'none', 'nil', 'with', 'finally']);
const OPTIONAL_VARIANT = new Set(['some', 'none', 'missing']);
const ASSERTIONS = /^\s*\.\s*(?:ok|is|isnt|close|text|bytes|throws|fail|skip)\b/;
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*/;

/** Token names: the playground's classes are `ok-<name>`; tokenTable() maps them to CodeMirror tags. */
export const TOKENS = ['comment', 'string', 'escape', 'invalid', 'number', 'version', 'keyword', 'control',
  'modifier', 'bool', 'self', 'type', 'typeDef', 'primitive', 'namespace', 'enumCase', 'function', 'functionDef',
  'successor', 'operator', 'punct', 'property', 'assertion', 'collection', 'regex', 'regexClass', 'regexGroup',
  'regexOp'];

function startState() {
  return {
    inRaw: false, inBlock: false, quote: null,
    // What the previous token makes of the next identifier: 'namespace' after `module`, 'type' after
    // object/role/enum, 'function' after native, 'member' after `::`, 'assertion' after `test.`.
    expect: null,
    afterDot: false, afterType: false, depth: 0,
    // matchNext: after =~ or !~, where m/…/ and s/…/…/ begin. rx: the regex literal being read, as
    // { pending, close, sub, part, multi, depth, cls, name, nameEnd, done }.
    matchNext: false, rx: null,
    // wl: the word list being read (Okkama-lang/okkama#1566), as { pending, close, multi, depth }.
    wl: null,
  };
}

function copyState(state) {
  return { ...state, rx: state.rx && { ...state.rx }, wl: state.wl && { ...state.wl } };
}

// A form that opens with its delimiter at the end of a line (m/ s/ qr/) runs to the closing delimiter and
// may hold # comments; any other slash form ends with its line, as an unterminated literal.
function blankLine(state) {
  if (state.rx && (state.rx.done || !state.rx.multi)) state.rx = null;
  if (state.wl && !state.wl.multi) state.wl = null;
}

// qw/…/ and qw{…} (Okkama-lang/okkama#1566): words, coloured as a string. Braces and a slash form that opens at
// the end of its line run over several lines; braces nest in pairs; only the delimiter and \\ are escaped.
function openWords(state) {
  state.wl = { pending: true, close: '/', multi: false, depth: 0 };
  state.afterDot = state.afterType = false;
  state.expect = null;
  return 'keyword';
}

function readWords(stream, state) {
  const wl = state.wl;
  if (wl.pending) {
    wl.pending = false;
    wl.close = stream.next() === '{' ? '}' : '/';
    wl.multi = wl.close === '}' || stream.match(/^\s*$/, false) !== null;
    return 'string';
  }
  if (stream.match(wl.close === '/' ? /^\\[\\/]/ : /^\\[\\{}]/)) return 'escape';
  const next = stream.peek();
  if (wl.close === '}' && next === '{') {
    stream.next();
    wl.depth++;
    return 'string';
  }
  if (next === wl.close) {
    stream.next();
    if (wl.close === '}' && wl.depth > 0) wl.depth--;
    else state.wl = null;
    return 'string';
  }
  if (!stream.match(/^[^\\/{}]+/)) stream.next();
  return 'string';
}

function openRegex(state, sub) {
  state.rx = { pending: true, close: '/', sub, part: 'pattern', multi: false, depth: 0, cls: false };
  state.afterDot = state.afterType = false;
  state.expect = null;
  return 'keyword';
}

const REGEX_ESCAPE = /^\\(?:[pP]\{[^}\/]*\}|x\{[^}\/]*\}|.)?/;

function readReplacement(stream, rx) {
  if (stream.match(/^\$(?:[0-9]+|\{[A-Za-z_][A-Za-z0-9_]*\})/)) return 'regexGroup';
  if (stream.match(/^(?:\$\$|\\(?:[nrt\\/{}"]|u\{[0-9A-Fa-f]{1,6}\}))/)) return 'escape';
  if (stream.peek() === '\\') {
    stream.next();
    stream.next();
    return 'invalid';
  }
  if (stream.peek() === rx.close) {
    stream.next();
    rx.done = true;
    return 'regex';
  }
  if (!stream.match(/^[^$\\/}]+/)) stream.next();
  return 'regex';
}

function readRegex(stream, state) {
  const rx = state.rx;
  if (rx.pending) {
    rx.pending = false;
    rx.close = stream.next() === '{' ? '}' : '/';
    rx.multi = rx.close === '}' || stream.match(/^\s*$/, false) !== null;
    return 'regex';
  }
  if (stream.match(/^\s+/)) return 'regex';
  if (rx.part === 'replacement') return readReplacement(stream, rx);
  if (rx.name) {
    rx.name = false;
    rx.nameEnd = true;
    stream.match(/^[A-Za-z_][A-Za-z0-9_]*/);
    return 'regexGroup';
  }
  if (rx.nameEnd) {
    rx.nameEnd = false;
    stream.next();
    return 'regexOp';
  }
  const ch = stream.peek();
  if (ch === '\\') {
    stream.match(REGEX_ESCAPE);
    return 'escape';
  }
  if (rx.cls) {
    if (stream.eat(']')) {
      rx.cls = false;
      return 'regexClass';
    }
    if (ch !== '/') {
      if (!stream.match(/^[^\]\\/]+/)) stream.next();
      return 'regexClass';
    }
    rx.cls = false; // a class ends before a slash, as the grammar has it
  }
  // # comments: in the forms that may span lines, at the start of a line or after a space.
  if (ch === '#' && rx.multi && (stream.pos === 0 || /\s/.test(stream.string.charAt(stream.pos - 1)))) {
    stream.match(rx.close === '}' ? /^#[^{}]*/ : /^#[^/]*/);
    return 'comment';
  }
  if (ch === rx.close) {
    if (rx.close === '}' && rx.depth > 0) {
      stream.next();
      rx.depth--;
      return 'regex';
    }
    if (rx.sub) {
      rx.sub = false;
      rx.part = 'replacement';
      if (rx.close === '}') stream.match(/^\}\s*\{?/);
      else stream.next();
      return 'regex';
    }
    stream.next();
    rx.done = true;
    return 'regex';
  }
  if (stream.match(/^\[\^?\]?/)) {
    rx.cls = true;
    return 'regexClass';
  }
  if (stream.match(/^\(\?<(?=[A-Za-z_][A-Za-z0-9_]*>)/)) {
    rx.name = true;
    return 'regexOp';
  }
  if (stream.match(/^(?:\(\?:|[()])/)) return 'regexOp';
  if (stream.match(/^(?:[*+?]|\{[0-9]+(?:,[0-9]*)?\})\??/)) return 'regexOp';
  if (stream.match(/^[\^$|]/)) return 'regexOp';
  if (ch === '{' && rx.close === '}') {
    stream.next();
    rx.depth++;
    return 'regex';
  }
  if (!stream.match(/^[^\\\[\](){}*+?^$|\/#\s]+/)) stream.next();
  return 'regex';
}

function readString(stream, state) {
  while (!stream.eol()) {
    if (stream.peek() === '\\') {
      // \n \r \t \" or \' \\ \u{…}; anything else after a backslash is an invalid escape.
      if (stream.pos > stream.start) return 'string';
      stream.next();
      const escape = state.quote === '"' ? /^(?:[nrt"\\]|u\{[0-9A-Fa-f]{1,6}\})/ : /^(?:[nrt'\\]|u\{[0-9A-Fa-f]{1,6}\})/;
      if (stream.match(escape)) return 'escape';
      stream.next();
      return 'invalid';
    }
    if (stream.next() === state.quote) {
      state.quote = null;
      return 'string';
    }
  }
  return 'string';
}

function word(stream, state, name) {
  if (name === 'qr' && stream.match(/^[/{]/, false)) return openRegex(state, false);
  if (name === 'qw' && stream.match(/^[/{]/, false)) return openWords(state);
  const after = state.afterDot;
  const afterType = state.afterType;
  const expect = state.expect;
  state.afterDot = false;
  state.afterType = false;
  state.expect = null;
  if (expect === 'namespace') {
    // module a/b/c v1.0.0
    stream.match(/^(?:\/[a-z_][A-Za-z0-9_]*)*/);
    return 'namespace';
  }
  if (expect === 'type') {
    if (/^[A-Z]/.test(name)) state.afterType = true;
    return 'typeDef';
  }
  if (expect === 'function') return 'functionDef';
  if (expect === 'member') return 'property';
  if (expect === 'assertion') return 'assertion';
  if (after) {
    if (OPTIONAL_VARIANT.has(name)) return 'enumCase';
    // Shape.circle, DbError.closed(reason), Maybe<int>.none, as the grammar's enumCases; Role.fake() is not one.
    if (afterType && name !== 'fake' && /^[a-z_]/.test(name)) return 'enumCase';
    return stream.match(/^\s*\(/, false) ? 'function' : 'property';
  }
  if (name === 'try' && stream.match(/^[?!]/)) return 'control';
  if (name === 'test' && stream.match(ASSERTIONS, false)) {
    state.expect = 'assertion-dot';
    return 'self';
  }
  if (name === 'hidden') {
    return stream.match(/^\s+(?:object|role|enum|const)\b|^\s+(?:async\s+)?[a-z_][A-Za-z0-9_]*\s*\(/, false) ? 'modifier' : null;
  }
  if (name === 'once') return stream.match(/^\s+let\b/, false) ? 'modifier' : null;
  if (name === 'async') return 'modifier';
  if (name === 'self') return 'self';
  if (name === 'true' || name === 'false') return 'bool';
  if (CONTROL.has(name)) return 'control';
  if (DECLARATION.has(name)) {
    if (name === 'module' && stream.match(/^\s+[a-z_]/, false)) state.expect = 'namespace';
    else if ((name === 'object' || name === 'role' || name === 'enum') && stream.match(/^\s+[A-Za-z_]/, false)) state.expect = 'type';
    else if (name === 'native' && stream.match(/^\s+[a-z_][A-Za-z0-9_]*\s*\(/, false)) state.expect = 'function';
    return 'keyword';
  }
  if (PRIMITIVE.has(name)) return 'primitive';
  if (BUILTIN_TYPE.has(name)) {
    state.afterType = true;
    return 'type';
  }
  if (/^[A-Z]/.test(name)) {
    state.afterType = true;
    return 'type';
  }
  if (RESERVED.has(name)) return 'invalid';
  if (stream.match(/^\s*\(/, false)) return name === 'main' ? 'functionDef' : 'function';
  return null;
}

function token(stream, state) {
  if (state.inRaw) {
    if (stream.skipTo('```')) {
      stream.pos += 3;
      state.inRaw = false;
    } else stream.skipToEnd();
    return 'string';
  }
  if (state.inBlock) {
    if (stream.skipTo('*/')) {
      stream.pos += 2;
      state.inBlock = false;
    } else stream.skipToEnd();
    return 'comment';
  }
  if (state.quote) return readString(stream, state);
  if (state.rx && stream.sol()) {
    state.rx.cls = false;
    if (state.rx.done || !state.rx.multi) state.rx = null;
  }
  if (state.rx?.done) {
    state.rx = null;
    if (stream.match(/^[A-Za-z]+/)) return 'keyword';
  }
  if (state.rx) return readRegex(stream, state);
  if (state.wl && stream.sol() && !state.wl.multi) state.wl = null;
  if (state.wl) return readWords(stream, state);
  if (stream.eatSpace()) return null;
  if (state.matchNext && !stream.match(/^\/[/*]/, false)) {
    state.matchNext = false;
    const form = stream.match(/^[ms](?=[/{])/);
    if (form) return openRegex(state, form[0] === 's');
  }

  if (stream.match('```')) {
    state.inRaw = true;
    return token(stream, state) || 'string';
  }
  if (stream.match('//')) {
    stream.skipToEnd();
    return 'comment';
  }
  if (stream.match('/*')) {
    state.inBlock = true;
    if (stream.skipTo('*/')) {
      stream.pos += 2;
      state.inBlock = false;
    } else stream.skipToEnd();
    return 'comment';
  }
  const ch = stream.peek();
  if (ch === '"' || ch === "'") {
    stream.next();
    state.quote = ch;
    state.afterDot = state.afterType = false;
    return readString(stream, state);
  }
  if (/[0-9]/.test(ch)) {
    state.afterDot = state.afterType = false;
    if (stream.match(/^0[bB][01]+(?:_[01]+)*\b/) || stream.match(/^0[xX][0-9a-fA-F]+(?:_[0-9a-fA-F]+)*\b/)) return 'number';
    stream.match(/^[0-9]+(?:_[0-9]+)*(?:\.[0-9]+(?:_[0-9]+)*(?:[eE][+-]?[0-9]+(?:_[0-9]+)*)?|[eE][+-]?[0-9]+(?:_[0-9]+)*)?/);
    return 'number';
  }
  if (stream.match(/^v[0-9]+\.[0-9]+\.[0-9]+\b/)) {
    state.afterDot = state.afterType = false;
    state.expect = null;
    return 'version';
  }
  const ident = stream.match(IDENT);
  if (ident) return word(stream, state, ident[0]);

  // Punctuation and operators.
  const wasType = state.afterType;
  state.afterType = false;
  state.afterDot = false;
  if (state.expect === 'assertion-dot' && stream.match(/^\s*\.\s*/)) {
    state.expect = 'assertion';
    return 'punct';
  }
  state.expect = null;
  if (stream.match('::')) {
    state.expect = 'member';
    return 'punct';
  }
  if (stream.match('...') || stream.match('..=') || stream.match('..')) return 'operator';
  if (stream.eat('.')) {
    state.afterDot = true;
    state.afterType = wasType;
    return 'punct';
  }
  if (ch === '^') {
    stream.next();
    // ^field = value (a successor's update) and ^Type (a successor type); otherwise bitwise xor.
    return stream.match(/^\s*[A-Za-z_]/, false) ? 'successor' : 'operator';
  }
  // Collection metaoperators (Okkama-lang/okkama#1619): @+ xs, @<= xs; `@%K:V` stays an array-of-maps type.
  if (ch === '@' && stream.match(/^@(?:<=|>=|[-+*/&|^<>]|%(?![A-Za-z_@%]))/)) return 'operator';
  if ((ch === '@' || ch === '%') && stream.match(/^[@%](?=[A-Za-z_@%])/)) return 'collection';
  if (stream.match('??') || stream.match('?.') || stream.match('**') || stream.match('?')) return 'invalid';
  // `$` is the current element (#1570) and `#` the last index in a subscript (#1599).
  if (ch === '$' || ch === '#') {
    stream.next();
    return 'operator';
  }
  if (ch === '`') {
    stream.next();
    return 'invalid';
  }
  if (ch === '>') {
    stream.next();
    // Maybe<int>.none: the case of an applied generic enum.
    if (stream.match(/^>>?/) || stream.eat('=')) return 'operator';
    state.afterType = stream.peek() === '.';
    return 'operator';
  }
  if (stream.match('=~') || stream.match('!~')) {
    state.matchNext = true;
    return 'operator';
  }
  if (stream.match(/^(?:->|&&|\|\||==|!=|<=|<<|<-|[<!&|~+\-*/%=])/)) return 'operator';
  stream.next();
  if (ch === '{' || ch === '(' || ch === '[') state.depth++;
  else if ((ch === '}' || ch === ')' || ch === ']') && state.depth > 0) state.depth--;
  return 'punct';
}

function indent(state, textAfter, context) {
  if (state.inBlock || state.inRaw || state.quote) return null;
  const closing = /^\s*[}\])]/.test(textAfter) ? 1 : 0;
  return Math.max(0, state.depth - closing) * context.unit;
}

/** The stream language definition (CodeMirror's StreamLanguage.define takes it with a tokenTable). */
export const okkamaStream = {
  name: 'okkama',
  startState,
  copyState,
  token,
  blankLine,
  indent,
  languageData: {
    commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
    closeBrackets: { brackets: ['(', '[', '{', '"', "'"] },
    indentOnInput: /^\s*[}\])]$/,
  },
};

/** Fill `element` with `text`, coloured as the editor colours Okkama. */
export function highlightInto(element, text) {
  element.textContent = '';
  const state = startState();
  const fragment = document.createDocumentFragment();
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    const stream = new StringStream(line, 4, 4);
    if (!line) blankLine(state);
    while (!stream.eol()) {
      const kind = token(stream, state);
      const piece = line.slice(stream.start, stream.pos);
      if (stream.pos === stream.start) {
        stream.next();
        fragment.append(line.slice(stream.start, stream.pos));
      } else if (kind) {
        const span = document.createElement('span');
        span.className = `ok-${kind}`;
        span.textContent = piece;
        fragment.append(span);
      } else fragment.append(piece);
      stream.start = stream.pos;
    }
    if (index < lines.length - 1) fragment.append('\n');
  });
  element.append(fragment);
}
