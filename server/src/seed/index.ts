import type { Db } from "@arkvo/db";
import { companyTemplateService } from "../services/company-templates.js";
import { builtInTemplates } from "./built-in-templates.js";

/**
 * Seed built-in templates on server startup.
 * - Creates templates that don't exist yet (by slug).
 * - Updates existing built-in templates if the blueprint changed.
 * - Never touches user-created (non-builtIn) templates.
 */
export async function seedBuiltInTemplates(db: Db): Promise<void> {
  const svc = companyTemplateService(db);

  for (const tpl of builtInTemplates) {
    const existing = await svc.getBySlug(tpl.slug);

    if (!existing) {
      await svc.create(
        {
          slug: tpl.slug,
          name: tpl.name,
          description: tpl.description,
          icon: tpl.icon,
          category: tpl.category,
          blueprint: tpl.blueprint,
          enabled: true,
        },
        undefined, // no userId — system-created
        true, // builtIn flag
      );
      console.log(`  [seed] Created built-in template: ${tpl.name}`);
    } else if (existing.builtIn) {
      // Update existing built-in template with latest blueprint
      await svc.update(existing.id, {
        name: tpl.name,
        description: tpl.description,
        icon: tpl.icon,
        category: tpl.category,
        blueprint: tpl.blueprint,
      });
    }
    // Skip if slug exists but is user-created (builtIn === false)
  }
}
