import { describe, expect, it } from 'vitest';
import { evaluateLicenseDecision } from '../bots/shared/license-guard.js';

const MIT_TEXT = `MIT License

Copyright (c) 2026 Example Author

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction.`;

const APACHE_TEXT = `Apache License
Version 2.0, January 2004
http://www.apache.org/licenses/
TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION`;

describe('license-guard', () => {
  it('accepts verified MIT license', () => {
    const res = evaluateLicenseDecision({ spdxId: 'MIT', rawText: MIT_TEXT });
    expect(res.allowed).toBe(true);
    expect(res.license).toBe('MIT');
    expect(res.attributionNotice).toContain('Copyright (c) 2026');
  });

  it('accepts verified Apache-2.0, BSD-3-Clause, and ISC licenses', () => {
    expect(evaluateLicenseDecision({ spdxId: 'Apache-2.0', rawText: APACHE_TEXT }).allowed).toBe(true);
    expect(
      evaluateLicenseDecision({ spdxId: 'BSD-3-Clause', rawText: 'Redistribution and use in source and binary forms.' })
        .allowed,
    ).toBe(true);
    expect(
      evaluateLicenseDecision({ spdxId: 'ISC', rawText: 'Permission to use, copy, modify, and/or distribute.' })
        .allowed,
    ).toBe(true);
  });

  it('hard-rejects MIT wrapped with Commons Clause', () => {
    const tainted = `${MIT_TEXT}\n\n"Commons Clause" License Condition v1.0: Without limiting other conditions...`;
    const res = evaluateLicenseDecision({ spdxId: 'MIT', rawText: tainted });
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain('Commons Clause');
  });

  it('hard-rejects GPL-3.0, AGPL-3.0, LGPL, SSPL, BUSL, and Non-Commercial', () => {
    expect(evaluateLicenseDecision({ spdxId: 'GPL-3.0', rawText: 'GNU General Public License' }).allowed).toBe(false);
    expect(evaluateLicenseDecision({ spdxId: 'AGPL-3.0', rawText: 'Affero General Public License' }).allowed).toBe(false);
    expect(evaluateLicenseDecision({ spdxId: 'LGPL-3.0', rawText: 'Lesser General Public License' }).allowed).toBe(false);
    expect(evaluateLicenseDecision({ spdxId: 'SSPL-1.0', rawText: 'Server Side Public License' }).allowed).toBe(false);
    expect(evaluateLicenseDecision({ spdxId: 'BUSL-1.1', rawText: 'Business Source License' }).allowed).toBe(false);
    expect(
      evaluateLicenseDecision({ spdxId: 'MIT', rawText: `${MIT_TEXT}\nFor Non-Commercial use only.` }).allowed,
    ).toBe(false);
  });

  it('hard-rejects missing license and NOASSERTION', () => {
    expect(evaluateLicenseDecision({ spdxId: null, rawText: '' }).allowed).toBe(false);
    expect(evaluateLicenseDecision({ spdxId: 'NOASSERTION', rawText: MIT_TEXT }).allowed).toBe(false);
    expect(evaluateLicenseDecision({ spdxId: 'MIT', rawText: '' }).allowed).toBe(false);
  });
});
