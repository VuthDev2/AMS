import { NextResponse } from 'next/server'

export async function GET() {
  const spec = {
    openapi: '3.1.0',
    info: {
      title: 'KIT Academic Management System (KIT AMS) API',
      version: '1.0.0',
      description: 'OpenAPI specification for Kirirom Institute of Technology Academic Management System endpoints.',
    },
    paths: {
      '/api/health': {
        get: {
          summary: 'Health check',
          responses: {
            '200': { description: 'Service is healthy' },
          },
        },
      },
      '/api/openapi': {
        get: {
          summary: 'OpenAPI 3.1 specification',
          responses: {
            '200': { description: 'OpenAPI JSON document' },
          },
        },
      },
      '/api/documents/{id}': {
        get: {
          summary: 'Retrieve authorized student/leave document',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'Document stream or signed URL' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
      '/api/leave-attachments': {
        post: {
          summary: 'Upload leave request supporting attachment',
          responses: {
            '200': { description: 'Attachment uploaded' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
      '/api/profile-photo': {
        get: {
          summary: 'Fetch user profile photo',
          parameters: [{ name: 'key', in: 'query', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'Image response' },
          },
        },
      },
    },
  }

  return NextResponse.json(spec)
}
