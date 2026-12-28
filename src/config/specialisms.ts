export const specialisms = [
  { slug: "architecture", name: "Architecture", description: "Architects, project architects and architectural design teams.", skills: ["Design development", "Documentation", "Project coordination"] },
  { slug: "interior-design", name: "Interior design", description: "Interior designers, space planners and design professionals.", skills: ["Space planning", "Materials", "Working drawings"] },
  { slug: "civil-structural", name: "Civil & structural engineering", description: "Civil, structural and infrastructure engineering professionals.", skills: ["Structural analysis", "Design coordination", "Technical documentation"] },
  { slug: "bim", name: "BIM & digital delivery", description: "BIM modellers, coordinators and digital construction specialists.", skills: ["Revit", "Coordination", "Model management"] },
  { slug: "construction", name: "Construction & site management", description: "Site engineers, construction managers and project delivery teams.", skills: ["Site execution", "Quality coordination", "Project planning"] },
  { slug: "quantity-surveying", name: "Quantity surveying & estimation", description: "Quantity surveyors, cost estimators and commercial specialists.", skills: ["BOQ", "Cost estimation", "Tender documentation"] },
  { slug: "project-management", name: "Project management", description: "Project managers overseeing design and delivery across the built environment.", skills: ["Scheduling", "Stakeholder coordination", "Delivery"] },
] as const;

export type SpecialismSlug = (typeof specialisms)[number]["slug"];
