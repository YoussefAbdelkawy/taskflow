// FR11 US11-2 AC2: the paging rule behind My tasks (20 rows per page, with the total).
// A pure function: same input, same output, the input list is never changed.
const { paginate, DEFAULT_PAGE_SIZE } = require('../../../src/business/rules/pagination');
const { ValidationError } = require('../../../src/business/errors/AppError');

const items = (count) => Array.from({ length: count }, (_, index) => ({ id: index + 1 }));
const ids = (page) => page.items.map((item) => item.id);

describe('paginate (US11-2)', () => {
  it('US11-2 AC2 the default page size is 20', () => {
    expect(DEFAULT_PAGE_SIZE).toBe(20);
    expect(paginate(items(45), {})).toEqual({
      items: items(20),
      total: 45,
      page: 1,
      pageSize: 20,
    });
  });

  // Boundary values on the number of items for one page size: last full page, a page with
  // one item, a page past the end
  it.each([
    { name: 'page 1 of 45', count: 45, page: 1, expectedLength: 20, firstId: 1 },
    { name: 'page 2 of 45', count: 45, page: 2, expectedLength: 20, firstId: 21 },
    {
      name: 'page 3 of 45 (the last, 5 items)',
      count: 45,
      page: 3,
      expectedLength: 5,
      firstId: 41,
    },
    { name: 'page 2 of 40 (exactly full)', count: 40, page: 2, expectedLength: 20, firstId: 21 },
    { name: 'page 3 of 41 (one item)', count: 41, page: 3, expectedLength: 1, firstId: 41 },
    {
      name: 'page 3 of 40 (past the end → empty)',
      count: 40,
      page: 3,
      expectedLength: 0,
      firstId: null,
    },
    { name: 'page 1 of 0 (no tasks at all)', count: 0, page: 1, expectedLength: 0, firstId: null },
  ])('US11-2 AC2 $name', ({ count, page, expectedLength, firstId }) => {
    const result = paginate(items(count), { page });

    expect(result.items).toHaveLength(expectedLength);
    expect(result.total).toBe(count);
    expect(result.items[0]?.id ?? null).toBe(firstId);
  });

  it('US11-2 keeps the order it was given and does not change the input list', () => {
    const list = items(25).reverse();
    const copy = list.map((item) => ({ ...item }));

    expect(ids(paginate(list, { page: 2, pageSize: 10 }))).toEqual([
      15, 14, 13, 12, 11, 10, 9, 8, 7, 6,
    ]);
    expect(list).toEqual(copy);
  });

  // Equivalence partitioning + boundary values on page and pageSize.
  // page: missing (→ 1) · whole number ≥ 1 (valid) · 0 or below · not whole · not a number.
  // pageSize: missing (→ 20) · 1..100 (valid) · 0 · 101 · not whole · not a number.
  describe('page and pageSize: equivalence classes and boundary values', () => {
    it.each([
      ['page missing → 1', { page: undefined }, { page: 1, pageSize: 20 }],
      ['page 1 (lowest valid)', { page: 1 }, { page: 1, pageSize: 20 }],
      ['page 1000 (far past the end is still valid)', { page: 1000 }, { page: 1000, pageSize: 20 }],
      ['pageSize missing → 20', { pageSize: undefined }, { page: 1, pageSize: 20 }],
      ['pageSize 1 (lowest valid)', { pageSize: 1 }, { page: 1, pageSize: 1 }],
      ['pageSize 100 (highest valid)', { pageSize: 100 }, { page: 1, pageSize: 100 }],
    ])('US11-2 %s', (_case, paging, expected) => {
      const { page, pageSize } = paginate(items(3), paging);

      expect({ page, pageSize }).toEqual(expected);
    });

    it.each([
      ['page 0 (just below the lowest)', { page: 0 }, 'Page must be a whole number of at least 1'],
      ['page -1', { page: -1 }, 'Page must be a whole number of at least 1'],
      ['page 1.5', { page: 1.5 }, 'Page must be a whole number of at least 1'],
      [
        'page NaN (text that is not a number)',
        { page: NaN },
        'Page must be a whole number of at least 1',
      ],
      ['pageSize 0', { pageSize: 0 }, 'Page size must be a whole number from 1 to 100'],
      [
        'pageSize 101 (just above the highest)',
        { pageSize: 101 },
        'Page size must be a whole number from 1 to 100',
      ],
      ['pageSize 2.5', { pageSize: 2.5 }, 'Page size must be a whole number from 1 to 100'],
      ['pageSize NaN', { pageSize: NaN }, 'Page size must be a whole number from 1 to 100'],
    ])('US11-2 %s → ValidationError (400)', (_case, paging, message) => {
      expect(() => paginate(items(3), paging)).toThrow(ValidationError);
      expect(() => paginate(items(3), paging)).toThrow(message);
    });
  });
});
