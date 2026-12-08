// Firestore REST exchanges typed JSON values, including timestamps and empty maps.
function encode(value) {
  if (value === null) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (Number.isInteger(value)) return { integerValue: String(value) };
  if (typeof value === 'number') return { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: encodeFields(value) } };
}

function encodeFields(value) {
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)]));
}

function decode(value) {
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return new Date(value.timestampValue);
  if ('integerValue' in value) return Number(value.integerValue);
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields);
  return Object.values(value)[0];
}

function decodeFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decode(value)]));
}

export function firestore({ origin, projectId, databaseId, token }) {
  const database = `projects/${projectId}/databases/${databaseId}`;
  const document = (path) => `${database}/documents/${path}`;
  async function request(action, body) {
    const response = await fetch(`${origin}/v1/${database}/documents:${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) {
      const error = new Error('Could not update the adaptive attempt.');
      error.code = data.error?.status;
      throw error;
    }
    return data;
  }
  async function read(paths, transaction) {
    const rows = await request('batchGet', { documents: paths.map(document), transaction });
    const found = new Map(
      rows.filter((row) => row.found).map(({ found }) => [found.name, decodeFields(found.fields)]),
    );
    return paths.map((path) => found.get(document(path)));
  }
  async function transaction(run) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { transaction } = await request('beginTransaction', { options: { readWrite: {} } });
      try {
        const { path, fields, timestampFields, partial } = await run((paths) => read(paths, transaction));
        await request('commit', {
          transaction,
          writes: [
            {
              update: { name: document(path), fields: encodeFields(fields) },
              ...(partial ? { updateMask: { fieldPaths: Object.keys(fields) } } : {}),
              updateTransforms: timestampFields.map((fieldPath) => ({
                fieldPath,
                setToServerValue: 'REQUEST_TIME',
              })),
            },
          ],
        });
        return;
      } catch (error) {
        await request('rollback', { transaction }).catch(() => {});
        if (error.code !== 'ABORTED' || attempt === 2) throw error;
      }
    }
  }
  return { transaction };
}
