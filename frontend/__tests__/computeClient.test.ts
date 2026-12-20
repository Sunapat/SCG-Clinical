import { describe, expect, it } from 'vitest'
import {
  ComputeClient,
  ComputeClientError,
  simulateFramingPass,
  validateRecutPlanes,
} from '../services/computeClient'

describe('ComputeClient Protocol Validation', () => {
  it('rejects more than 2 cutting planes matching app.py /recut rule', () => {
    expect(() =>
      validateRecutPlanes([
        { centroid: [0, 5, 0], normal: [0, 1, 0], npts: 10 },
        { centroid: [0, 15, 0], normal: [0, 1, 0], npts: 10 },
        { centroid: [0, 25, 0], normal: [0, 1, 0], npts: 10 },
      ]),
    ).toThrow(ComputeClientError)
  })

  it('rejects zero-length plane normal vectors', () => {
    expect(() =>
      validateRecutPlanes([{ centroid: [0, 10, 0], normal: [0, 0, 0], npts: 0 }]),
    ).toThrow(ComputeClientError)
  })

  it('enforces 6-12 photo count before uploading to /jobs', async () => {
    const client = new ComputeClient('http://localhost:8000')
    const fakeFiles = [new File(['x'], '1.jpg'), new File(['x'], '2.jpg')]
    await expect(client.submitForFraming(fakeFiles)).rejects.toThrow(ComputeClientError)
  })

  it('supports immediate AbortSignal cancellation during pipeline execution', async () => {
    const ac = new AbortController()
    ac.abort()
    await expect(simulateFramingPass(8, ac.signal)).rejects.toThrow()
  })
})
