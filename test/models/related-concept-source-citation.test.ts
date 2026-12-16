import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RelatedConcept, Citation } from '../../src/models/index.js';

describe('RelatedConcept.sourceId / citation — native model attributes', () => {
  it('accepts sourceId and citation in the constructor', () => {
    const rc = new RelatedConcept({
      type: 'references',
      sourceId: 'vim-2.2',
      citation: {
        ref: { source: 'OIML V2-200:2012', id: '2.2' },
        locality: { type: 'definition', reference_from: '2.2' },
        link: 'https://example.com/vim',
      },
    });
    assert.equal(rc.sourceId, 'vim-2.2');
    assert.ok(rc.citation instanceof Citation);
    assert.equal(rc.citation?.ref?.source, 'OIML V2-200:2012');
    assert.equal(rc.citation?.ref?.id, '2.2');
    assert.equal(rc.citation?.locality?.type, 'definition');
    assert.equal(rc.citation?.locality?.referenceFrom, '2.2');
    assert.equal(rc.citation?.link, 'https://example.com/vim');
  });

  it('defaults sourceId and citation to null', () => {
    const rc = new RelatedConcept({ type: 'see' });
    assert.equal(rc.sourceId, null);
    assert.equal(rc.citation, null);
  });

  it('round-trips sourceId and citation through toJSON/fromJSON', () => {
    const rc = new RelatedConcept({
      type: 'references',
      sourceId: 'x',
      citation: { ref: { source: 'ISO' }, link: 'https://x' },
    });
    const json = rc.toJSON();
    assert.equal(json.sourceId, 'x');
    assert.equal((json.citation as { link?: string }).link, 'https://x');

    const restored = RelatedConcept.fromJSON(JSON.parse(JSON.stringify(json)));
    assert.equal(restored.sourceId, 'x');
    assert.equal(restored.citation?.link, 'https://x');
    assert.equal(restored.citation?.ref?.source, 'ISO');
  });

  it('omits sourceId and citation from toJSON when null', () => {
    const json = new RelatedConcept({ type: 'see' }).toJSON();
    assert.equal(json.sourceId, undefined);
    assert.equal(json.citation, undefined);
  });

  it('accepts the snake_case source_id alias', () => {
    const rc = new RelatedConcept({ type: 'see', source_id: 'abc' });
    assert.equal(rc.sourceId, 'abc');
  });
});
