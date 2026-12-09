/**
 * 条文語 (Jobungo) v1.0 コアパーサー＆3値論理評価エンジン
 * Browser (window.JobungoEngine) / Node.js (module.exports) 両対応
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.JobungoEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const UNKNOWN = '人の判断';

  function normalizeText(src) {
    return src
      .replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0))
      .replace(/．/g, '.')
      .replace(/（/g, '(').replace(/）/g, ')')
      .replace(/｛/g, '{').replace(/｝/g, '}')
      .replace(/：/g, ':').replace(/，/g, ',')
      .replace(/＋/g, '+').replace(/－/g, '-').replace(/−/g, '-')
      .replace(/＊/g, '×').replace(/\*/g, '×')
      .replace(/／/g, '÷').replace(/\//g, '÷')
      .replace(/＞＝|>=/g, '≧')
      .replace(/＜＝|<=/g, '≦')
      .replace(/！＝|!=/g, '≠')
      .replace(/＝＝|==/g, '=')
      .replace(/(?<!=)>/g, '＞').replace(/</g, '＜');
  }

  function logicAnd(a, b) {
    if (a === false || b === false) return false;
    if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
    if (a === true && b === true) return true;
    throw new Error(`論理積(かつ)に真偽値以外が渡されました: ${a}, ${b}`);
  }

  function logicOr(a, b) {
    if (a === true || b === true) return true;
    if (a === UNKNOWN || b === UNKNOWN) return UNKNOWN;
    if (a === false && b === false) return false;
    throw new Error(`論理和(または)に真偽値以外が渡されました: ${a}, ${b}`);
  }

  function logicNot(a) {
    if (a === UNKNOWN) return UNKNOWN;
    if (typeof a === 'boolean') return !a;
    throw new Error(`否定に真偽値以外が渡されました: ${a}`);
  }

  function preprocessStatements(code) {
    const rawLines = code.split(/\r?\n/);
    const logicalLines = [];
    let braceDepth = 0;

    for (let i = 0; i < rawLines.length; i++) {
      let line = rawLines[i];
      let inStr = false;
      let clean = '';
      for (let j = 0; j < line.length; j++) {
        const ch = line[j];
        if (ch === '"') inStr = !inStr;
        if (!inStr && (ch === '#' || ch === '※')) break;
        clean += ch;
      }
      if (!clean.trim()) continue;

      const trimmed = clean.trim();
      const isIndented = /^[ \t　]+/.test(clean);

      if (logicalLines.length > 0 && (isIndented || braceDepth > 0)) {
        logicalLines[logicalLines.length - 1].text += '\n' + trimmed;
      } else {
        logicalLines.push({ lineNo: i + 1, text: trimmed });
      }

      for (const ch of trimmed) {
        if (ch === '{') braceDepth++;
        if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
      }
    }
    return logicalLines;
  }

  function splitTopLevel(str, delimiter) {
    const parts = [];
    let depthParen = 0, depthBrace = 0, inStr = false;
    let buf = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '"') inStr = !inStr;
      if (!inStr) {
        if (ch === '(') depthParen++;
        else if (ch === ')') depthParen--;
        else if (ch === '{') depthBrace++;
        else if (ch === '}') depthBrace--;
      }
      if (!inStr && depthParen === 0 && depthBrace === 0 && str.slice(i, i + delimiter.length) === delimiter) {
        parts.push(buf.trim());
        buf = '';
        i += delimiter.length - 1;
      } else {
        buf += ch;
      }
    }
    if (buf.trim()) parts.push(buf.trim());
    return parts;
  }

  function splitByKeyword(str, keyword) {
    const parts = [];
    let depthParen = 0, depthBrace = 0, inStr = false;
    let buf = '';
    const tokens = str.split(/(\s+)/);
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      for (const ch of tok) {
        if (ch === '"') inStr = !inStr;
        if (!inStr) {
          if (ch === '(') depthParen++;
          else if (ch === ')') depthParen--;
          else if (ch === '{') depthBrace++;
          else if (ch === '}') depthBrace--;
        }
      }
      if (!inStr && depthParen === 0 && depthBrace === 0 && tok === keyword) {
        parts.push(buf.trim());
        buf = '';
      } else {
        buf += tok;
      }
    }
    parts.push(buf.trim());
    return parts;
  }

  class Interpreter {
    constructor() {
      this.types = {};
      this.enumValues = {};
      this.structs = {};
      this.vars = {};
      this.rules = {};
      this.queries = [];
      this.cache = new Map();
      this.callStack = new Set();
    }

    parseProgram(code) {
      const stmts = preprocessStatements(code);
      for (const stmt of stmts) {
        this.parseStatement(stmt.text, stmt.lineNo);
      }
    }

    parseStatement(raw, lineNo) {
      const text = normalizeText(raw).trim();

      if (text.startsWith('種類 ')) {
        const m = text.match(/^種類\s+([^\s=]+)\s*=\s*(.+)$/);
        if (!m) throw new Error(`[行 ${lineNo}] 種類宣言の構文が不正です: ${text}`);
        const name = m[1];
        const vals = m[2].split('|').map(s => s.trim()).filter(Boolean);
        this.types[name] = new Set(vals);
        for (const v of vals) this.enumValues[v] = name;
        return;
      }

      if (text.startsWith('構造 ')) {
        const m = text.match(/^構造\s+([^\s{]+)\s*\{([\s\S]*)\}$/);
        if (!m) throw new Error(`[行 ${lineNo}] 構造体宣言の構文が不正です: ${text}`);
        const name = m[1];
        const fields = {};
        const entries = splitTopLevel(m[2], ',');
        for (const e of entries) {
          const kv = e.split(':').map(s => s.trim());
          if (kv.length === 2) fields[kv[0]] = kv[1];
        }
        this.structs[name] = fields;
        return;
      }

      if (text.startsWith('決まり ')) {
        const headerMatch = text.match(/^決まり\s+([^\s(]+)(?:\(([^)]*)\))?\s*とは[、,]?\s*([\s\S]+)$/);
        if (!headerMatch) throw new Error(`[行 ${lineNo}] 決まり文の構文が不正です: ${text}`);
        const name = headerMatch[1];
        const paramsRaw = headerMatch[2] || '';
        let rest = headerMatch[3].trim();

        const params = [];
        if (paramsRaw.trim()) {
          for (const p of splitTopLevel(paramsRaw, ',')) {
            if (p.includes(':')) {
              const [pName, pType] = p.split(':').map(s => s.trim());
              params.push({ name: pName, type: pType });
            } else {
              params.push({ name: p.trim(), type: null });
            }
          }
        }

        let effect = null;
        const effIdx = rest.lastIndexOf('\n効果 ');
        if (effIdx !== -1) {
          effect = rest.slice(effIdx + 4).trim();
          rest = rest.slice(0, effIdx).trim();
        } else {
          const inlineEff = rest.match(/\s+効果\s+([^\s]+)$/);
          if (inlineEff) {
            effect = inlineEff[1];
            rest = rest.slice(0, inlineEff.index).trim();
          }
        }

        let exception = null;
        const excIdx = rest.indexOf('\nただし ');
        if (excIdx !== -1) {
          exception = rest.slice(excIdx + 5).trim();
          rest = rest.slice(0, excIdx).trim();
        } else {
          const inlineExc = rest.match(/\s+ただし\s+(.+)$/);
          if (inlineExc) {
            exception = inlineExc[1].trim();
            rest = rest.slice(0, inlineExc.index).trim();
          }
        }

        this.rules[name] = { name, params, body: rest, exception, effect, lineNo };
        return;
      }

      if (text.startsWith('問い ')) {
        let exprText = text.slice(3).trim();
        let expected = null;
        const arrowIdx = exprText.lastIndexOf('=>');
        if (arrowIdx !== -1) {
          expected = exprText.slice(arrowIdx + 2).trim();
          exprText = exprText.slice(0, arrowIdx).trim();
        }
        this.queries.push({ lineNo, exprText, expected });
        return;
      }

      const declMatch = text.match(/^(数|真偽|文字列|日時|期間|[^\s=(]+)\s+([^\s=(]+)(?:\(([^)]+)\))?(?:\s*=\s*([\s\S]+))?$/);
      if (declMatch && (['数', '真偽', '文字列', '日時', '期間'].includes(declMatch[1]) || this.structs[declMatch[1]])) {
        const typeName = declMatch[1];
        const varName = declMatch[2];
        const indexType = declMatch[3] || null;
        const initExpr = declMatch[4] || null;

        if (indexType) {
          this.vars[varName] = {};
        } else if (initExpr !== null) {
          if (this.structs[typeName] && initExpr.trim().startsWith('{')) {
            this.vars[varName] = this.evalStructLiteral(initExpr.trim(), {});
          } else {
            this.vars[varName] = this.evalExpr(initExpr.trim(), {});
          }
        } else {
          this.vars[varName] = undefined;
        }
        return;
      }

      const assignMatch = text.match(/^([^\s=(]+)(?:\(([^)]+)\))?\s*=\s*([\s\S]+)$/);
      if (assignMatch) {
        const varName = assignMatch[1];
        const idxVal = assignMatch[2] || null;
        const rhs = assignMatch[3].trim();
        if (!(varName in this.vars)) {
          throw new Error(`[行 ${lineNo}] 宣言されていない変数への代入です: ${varName}`);
        }
        const val = rhs.startsWith('{') ? this.evalStructLiteral(rhs, {}) : this.evalExpr(rhs, {});
        if (idxVal) {
          this.vars[varName][idxVal.trim()] = val;
        } else {
          this.vars[varName] = val;
        }
        return;
      }

      throw new Error(`[行 ${lineNo}] 解釈できない構文です: ${text}`);
    }

    evalStructLiteral(lit, env) {
      const inner = lit.slice(1, -1).trim();
      const obj = {};
      if (!inner) return obj;
      const pairs = splitTopLevel(inner, ',');
      for (const p of pairs) {
        const colonIdx = p.indexOf(':');
        if (colonIdx === -1) continue;
        const k = p.slice(0, colonIdx).trim();
        const vExpr = p.slice(colonIdx + 1).trim();
        if (vExpr.startsWith('{') && vExpr.endsWith('}')) {
          obj[k] = this.evalSetOrStructLiteral(vExpr, env);
        } else {
          obj[k] = this.evalExpr(vExpr, env);
        }
      }
      return obj;
    }

    evalSetOrStructLiteral(lit, env) {
      const inner = lit.slice(1, -1).trim();
      if (!inner) return new Set();
      const parts = splitTopLevel(inner, ',');
      if (parts[0].includes(':')) {
        return this.evalStructLiteral(lit, env);
      }
      const s = new Set();
      for (const item of parts) {
        s.add(this.evalExpr(item, env));
      }
      return s;
    }

    evalExpr(expr, env) {
      const e = expr.trim();

      if (e.startsWith('場合:')) {
        return this.evalCaseExpr(e.slice(3).trim(), env);
      }

      const orParts = splitByKeyword(e, 'または');
      if (orParts.length > 1) {
        let acc = this.evalExpr(orParts[0], env);
        for (let i = 1; i < orParts.length; i++) {
          if (acc === true) return true;
          acc = logicOr(acc, this.evalExpr(orParts[i], env));
        }
        return acc;
      }

      const andParts = splitByKeyword(e, 'かつ');
      if (andParts.length > 1) {
        let acc = this.evalExpr(andParts[0], env);
        for (let i = 1; i < andParts.length; i++) {
          if (acc === false) return false;
          acc = logicAnd(acc, this.evalExpr(andParts[i], env));
        }
        return acc;
      }

      if (e.startsWith('否定 ')) {
        return logicNot(this.evalExpr(e.slice(3).trim(), env));
      }

      const inMatch = this.matchTopLevelCollectionIn(e);
      if (inMatch) {
        const col = this.evalExpr(inMatch.collection, env);
        const elem = this.evalExpr(inMatch.element, env);
        if (col instanceof Set) return col.has(elem);
        if (Array.isArray(col)) return col.includes(elem);
        throw new Error(`集合演算の対象が集合ではありません: ${inMatch.collection}`);
      }

      const cmpOps = ['≧', '≦', '＞', '＜', '≠', '='];
      for (const op of cmpOps) {
        const idx = this.findTopLevelOperator(e, op);
        if (idx !== -1) {
          const left = this.evalExpr(e.slice(0, idx), env);
          const right = this.evalExpr(e.slice(idx + op.length), env);
          // 等価(=)・不等(≠)では「人の判断」自体を値として比較できるようにする
          if (op === '=') return left === right;
          if (op === '≠') return left !== right;
          if (left === UNKNOWN || right === UNKNOWN) return UNKNOWN;
          switch (op) {
            case '≧': return left >= right;
            case '≦': return left <= right;
            case '＞': return left > right;
            case '＜': return left < right;
          }
        }
      }

      for (const op of ['+', '-']) {
        const idx = this.findTopLevelOperatorLast(e, op);
        if (idx > 0) {
          const left = this.evalExpr(e.slice(0, idx), env);
          const right = this.evalExpr(e.slice(idx + 1), env);
          return op === '+' ? left + right : left - right;
        }
      }

      for (const op of ['×', '÷']) {
        const idx = this.findTopLevelOperatorLast(e, op);
        if (idx > 0) {
          const left = this.evalExpr(e.slice(0, idx), env);
          const right = this.evalExpr(e.slice(idx + 1), env);
          if (op === '÷' && right === 0) throw new Error('0による除算が発生しました');
          return op === '×' ? left * right : left / right;
        }
      }

      if (e.startsWith('(') && e.endsWith(')') && this.isWrappedBySingleParen(e)) {
        return this.evalExpr(e.slice(1, -1), env);
      }

      if (e.startsWith('{') && e.endsWith('}')) {
        return this.evalSetOrStructLiteral(e, env);
      }

      if (e === '真') return true;
      if (e === '偽') return false;
      if (e === UNKNOWN) return UNKNOWN;
      if (/^-?\d+(\.\d+)?$/.test(e)) return Number(e);
      if (e.startsWith('"') && e.endsWith('"')) return e.slice(1, -1);
      if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$/.test(e)) return Date.parse(e);

      const callMatch = e.match(/^([^\s(.]+)\((.*)\)$/);
      if (callMatch && this.isWrappedBySingleParen(e.slice(callMatch[1].length))) {
        const fnName = callMatch[1];
        const argStr = callMatch[2].trim();
        const args = argStr ? splitTopLevel(argStr, ',').map(a => this.evalExpr(a, env)) : [];
        if (this.rules[fnName]) {
          return this.callRule(fnName, args);
        }
        if (fnName in this.vars && typeof this.vars[fnName] === 'object' && args.length === 1) {
          const val = this.vars[fnName][args[0]];
          if (val === undefined) throw new Error(`未設定の添字参照です: ${fnName}(${args[0]})`);
          return val;
        }
        throw new Error(`未定義の決まり・関数呼び出しです: ${fnName}`);
      }

      if (this.rules[e]) {
        return this.callRule(e, []);
      }

      if (e.includes('.')) {
        const parts = e.split('.');
        let cur = this.resolveIdentifier(parts[0], env);
        for (let i = 1; i < parts.length; i++) {
          if (cur == null || typeof cur !== 'object') {
            throw new Error(`プロパティ参照に失敗しました: ${e}`);
          }
          cur = cur[parts[i]];
        }
        if (cur === undefined) throw new Error(`未定義のプロパティです: ${e}`);
        return cur;
      }

      return this.resolveIdentifier(e, env);
    }

    evalCaseExpr(body, env) {
      const lines = body.split('\n').map(l => l.trim()).filter(Boolean);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line === 'その他') {
          return this.evalExpr(lines[i + 1], env);
        }
        if (line.endsWith(' のとき')) {
          const condStr = line.slice(0, -4).trim();
          const condVal = this.evalExpr(condStr, env);
          if (condVal === true) {
            return this.evalExpr(lines[i + 1], env);
          }
          if (condVal === UNKNOWN) {
            return UNKNOWN;
          }
          i++;
        }
      }
      throw new Error('場合: 分岐でどの条件にも一致せず「その他」もありません');
    }

    resolveIdentifier(name, env) {
      if (name in env) return env[name];
      if (name in this.vars) {
        if (this.vars[name] === undefined) throw new Error(`値が未設定の変数です: ${name}`);
        return this.vars[name];
      }
      if (name in this.enumValues) return name;
      throw new Error(`宣言されていない名前です: ${name}`);
    }

    callRule(name, args) {
      const rule = this.rules[name];
      if (!rule) throw new Error(`未定義の決まりです: ${name}`);
      if (rule.params.length !== args.length) {
        throw new Error(`決まり「${name}」の引数個数が一致しません（期待: ${rule.params.length}, 実際: ${args.length}）`);
      }

      const key = `${name}:${JSON.stringify(args, (_, v) => v instanceof Set ? [...v] : v)}`;
      if (this.callStack.has(key)) {
        throw new Error(`決まりの循環参照を検出しました: ${name}`);
      }
      if (this.cache.has(key)) {
        return this.cache.get(key);
      }

      this.callStack.add(key);
      try {
        const localEnv = {};
        rule.params.forEach((p, idx) => {
          localEnv[p.name] = args[idx];
        });

        let result = this.evalExpr(rule.body, localEnv);
        if (rule.exception) {
          const excVal = this.evalExpr(rule.exception, localEnv);
          if (excVal === true) {
            result = false;
          } else if (excVal === UNKNOWN && result === true) {
            result = UNKNOWN;
          }
        }
        this.cache.set(key, result);
        return result;
      } finally {
        this.callStack.delete(key);
      }
    }

    formatOutcome(val, effect) {
      let status = String(val);
      if (val === true) status = '成立';
      else if (val === false) status = '不成立';
      else if (val === UNKNOWN) status = '未確定';

      if (effect) {
        if (val === true) return `${status} [効果: ${effect}]`;
        if (val === false) return `${status} [効果: ${effect}違反/不発生]`;
        if (val === UNKNOWN) return `${status} [効果: ${effect}（人の判断待ち）]`;
      }
      return status;
    }

    runQueries() {
      return this.queries.map(q => {
        const rawVal = this.evalExpr(q.exprText, {});
        let effect = null;
        const m = q.exprText.match(/^([^\s(]+)\s*(\(|$)/);
        if (m && this.rules[m[1]]) {
          effect = this.rules[m[1]].effect;
        }
        const statusLabel = rawVal === true ? '成立' : rawVal === false ? '不成立' : rawVal === UNKNOWN ? '未確定' : String(rawVal);
        const formatted = this.formatOutcome(rawVal, effect);
        const passed = q.expected ? (statusLabel === q.expected || formatted === q.expected) : null;
        return {
          lineNo: q.lineNo,
          exprText: q.exprText,
          rawVal,
          statusLabel,
          formatted,
          effect,
          expected: q.expected,
          passed
        };
      });
    }

    isWrappedBySingleParen(s) {
      if (!s.startsWith('(') || !s.endsWith(')')) return false;
      let depth = 0, inStr = false;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === '"') inStr = !inStr;
        if (!inStr) {
          if (s[i] === '(') depth++;
          if (s[i] === ')') depth--;
          if (depth === 0 && i < s.length - 1) return false;
        }
      }
      return depth === 0;
    }

    findTopLevelOperator(s, op) {
      let depthP = 0, depthB = 0, inStr = false;
      for (let i = 0; i <= s.length - op.length; i++) {
        const ch = s[i];
        if (ch === '"') inStr = !inStr;
        if (!inStr) {
          if (ch === '(') depthP++;
          else if (ch === ')') depthP--;
          else if (ch === '{') depthB++;
          else if (ch === '}') depthB--;
          if (depthP === 0 && depthB === 0 && s.slice(i, i + op.length) === op) {
            return i;
          }
        }
      }
      return -1;
    }

    findTopLevelOperatorLast(s, op) {
      let depthP = 0, depthB = 0, inStr = false, found = -1;
      for (let i = 0; i <= s.length - op.length; i++) {
        const ch = s[i];
        if (ch === '"') inStr = !inStr;
        if (!inStr) {
          if (ch === '(') depthP++;
          else if (ch === ')') depthP--;
          else if (ch === '{') depthB++;
          else if (ch === '}') depthB--;
          if (depthP === 0 && depthB === 0 && s.slice(i, i + op.length) === op) {
            found = i;
          }
        }
      }
      return found;
    }

    matchTopLevelCollectionIn(s) {
      const idxNi = this.findTopLevelOperator(s, ' に ');
      if (idxNi === -1) return null;
      const rest = s.slice(idxNi + 3);
      const idxGa = this.findTopLevelOperator(rest, ' が含まれる');
      if (idxGa === -1 || idxGa + 6 !== rest.length) return null;
      return {
        collection: s.slice(0, idxNi).trim(),
        element: rest.slice(0, idxGa).trim()
      };
    }
  }

  function evaluateJobungo(code) {
    const interpreter = new Interpreter();
    interpreter.parseProgram(code);
    const results = interpreter.runQueries();
    return { interpreter, results };
  }

  return { Interpreter, evaluateJobungo, UNKNOWN };
}));
