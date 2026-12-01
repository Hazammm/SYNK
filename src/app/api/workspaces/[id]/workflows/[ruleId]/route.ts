import { api } from "@/lib/errors";
import { authorizeWrite, readWrite } from "@/lib/write-request";
import { deleteRule, setRuleEnabled } from "@/features/workflows/service";
type Context = { params: Promise<{ id: string; ruleId: string }> };

// Body { enabled }.
export async function PATCH(request: Request, context: Context) {
  return api(async () => {
    const { user, body } = await readWrite(request);
    const { id, ruleId } = await context.params;
    return setRuleEnabled(user.id, id, ruleId, body);
  });
}

export async function DELETE(request: Request, context: Context) {
  return api(async () => {
    const user = await authorizeWrite(request);
    const { id, ruleId } = await context.params;
    return deleteRule(user.id, id, ruleId);
  });
}
