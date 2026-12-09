#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { evaluateJobungo } = require('../core/evaluator.js');

const ROOT = path.resolve(__dirname, '../..');

function collectJbFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(collectJbFiles(full));
    } else if (entry.name.endsWith('.jb')) {
      results.push(full);
    }
  }
  return results;
}

function main() {
  const lawFiles = collectJbFiles(path.join(ROOT, 'laws'));
  const caseFiles = collectJbFiles(path.join(ROOT, 'cases'));
  const allFiles = [...lawFiles, ...caseFiles];

  if (allFiles.length === 0) {
    console.log('検証対象の .jb ファイルが見つかりませんでした。');
    process.exit(0);
  }

  let hasFailure = false;
  let totalQueries = 0;

  console.log(`=== 条文語 (Jobungo) 自動検証 (${allFiles.length} ファイル) ===\n`);

  for (const file of allFiles) {
    const rel = path.relative(ROOT, file);
    const code = fs.readFileSync(file, 'utf8');
    try {
      const { results } = evaluateJobungo(code);
      console.log(`[OK] ${rel} (問い: ${results.length}件)`);
      for (const r of results) {
        totalQueries++;
        const mark = r.passed === false ? 'NG' : r.passed === true ? 'PASS' : 'INFO';
        console.log(`   - [${mark}] L${r.lineNo}: ${r.exprText} -> ${r.formatted}`);
        if (r.passed === false) {
          console.error(`     期待結果不一致: 期待="${r.expected}", 実際="${r.statusLabel}"`);
          hasFailure = true;
        }
      }
    } catch (err) {
      console.error(`[ERROR] ${rel}: ${err.message}`);
      hasFailure = true;
    }
  }

  console.log(`\n検証完了: ファイル数=${allFiles.length}, 評価した問い=${totalQueries}`);
  if (hasFailure) {
    console.error('検証に失敗した項目があります。');
    process.exit(1);
  }
}

main();
