import { Router, Request, Response } from 'express';
import { HWSPR02_CODES } from '../utils/hwspr02-parameter-codes';
import { ParameterCodesResponse } from '../types';

const router: Router = Router();

const getSectionData = (section: string): ParameterCodesResponse => {
  switch (section) {
    case 'brtc':
      return { section, data: HWSPR02_CODES.brtc };
    case 'regions':
      return { section, data: HWSPR02_CODES.regions };
    case 'codes':
      return { section, data: HWSPR02_CODES.codes };
    case 'all':
    default:
      return { section: 'all', data: HWSPR02_CODES };
  }
};

// JSON-RPC 2.0 MCP Protocol 엔드포인트 (MCP Inspector용)
router.post('/', async (req: Request, res: Response) => {
  const { jsonrpc, id, method, params } = req.body;

  console.log('MCP Request:', req.body);

  // JSON-RPC 2.0 validation
  if (jsonrpc !== '2.0') {
    return res.status(400).json({
      jsonrpc: '2.0',
      id: id || null,
      error: {
        code: -32600,
        message: 'Invalid Request: jsonrpc must be "2.0"',
      },
    });
  }

  switch (method) {
    case 'initialize':
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion,
          capabilities: {
            tools: {
              listChanged: true,
            },
            resources: {},
            prompts: {},
          },
          serverInfo: {
            name: 'Gong Gong Rent MCP Server',
            version: '1.0.0',
          },
        },
      });

    case 'notifications/initialized':
      return res.status(202).send('Accepted');

    case 'tools/list':
      try {
        const tools = [
          {
            name: 'get-parameter-codes',
            description: 'Get public rental housing parameter codes for HWSPR02 (sections: brtc, regions, codes, all).',
            inputSchema: {
              type: 'object',
              properties: {
                section: {
                  type: 'string',
                  description: 'Optional section to fetch (brtc, regions, codes, all). Default: all.',
                },
              },
              required: [],
            },
          },
        ];

        return res.json({
          jsonrpc: '2.0',
          id,
          result: { tools },
        });
      } catch (error) {
        console.error('Failed to get tool list:', error);
        return res.status(500).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32603,
            message: `Failed to list tools: ${error instanceof Error ? error.message : 'Unknown error'}`,
          },
        });
      }

    case 'tools/call': {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};

      if (!toolName) {
        return res.status(400).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32602,
            message: 'Invalid params: tool name is required',
          },
        });
      }

      try {
        let mcpContent: Array<{ type: string; text: string }>;

        switch (toolName) {
          case 'get-parameter-codes': {
            const section = typeof toolArgs.section === 'string' ? toolArgs.section : 'all';
            const response = getSectionData(section);

            mcpContent = [
              {
                type: 'text',
                text: JSON.stringify(response, null, 2),
              },
            ];
            break;
          }

          default:
            return res.status(400).json({
              jsonrpc: '2.0',
              id,
              error: {
                code: -32601,
                message: `Unknown tool: ${toolName}`,
              },
            });
        }

        return res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: mcpContent,
          },
        });
      } catch (error) {
        console.error('Gong Gong Rent tool execution error:', error);
        return res.status(500).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32603,
            message: `Failed to execute tool: ${error instanceof Error ? error.message : 'Unknown error'}`,
          },
        });
      }
    }

    case 'resources/list':
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [],
        },
      });

    case 'prompts/list':
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          prompts: [],
        },
      });

    default:
      return res.status(400).json({
        jsonrpc: '2.0',
        id,
        error: {
          code: -32601,
          message: `Method not found: ${method}`,
        },
      });
  }
});

export default router;
