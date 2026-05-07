-- ══════════════════════════════════════════════════════════════════
--  BOSLEI  —  Seed data
--  System templates (blueprints) visible to every user.
--  A "blueprint" JSON seeds a new native project: columns, labels,
--  sprints and starter tickets in one shot.
-- ══════════════════════════════════════════════════════════════════

INSERT INTO boslei_templates (owner_id, name, description, icon, color, methodology, category, is_official, blueprint) VALUES
(NULL, 'Scrum ágil', 'Sprints de 2 semanas, backlog priorizado y ceremonias base.', '🏃', '#a78bfa', 'scrum', 'engineering', TRUE,
 '{
   "columns":[
     {"name":"Backlog","color":"#64748b","is_done":false},
     {"name":"Por hacer","color":"#94a3b8","is_done":false},
     {"name":"En progreso","color":"#3b82f6","is_done":false},
     {"name":"En review","color":"#f59e0b","is_done":false},
     {"name":"Hecho","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"frontend","color":"#60a5fa"},
     {"name":"backend","color":"#a78bfa"},
     {"name":"bug","color":"#ef4444"},
     {"name":"enhancement","color":"#22c55e"}
   ],
   "sprints":[
     {"name":"Sprint 1","goal":"Primer sprint del proyecto","status":"active","starts_at_offset":0,"ends_at_offset":14}
   ],
   "tickets":[
     {"title":"Kickoff del proyecto","type":"task","priority":"high","column":"Por hacer","sprint":"Sprint 1"},
     {"title":"Definir roles y responsabilidades","type":"task","priority":"medium","column":"Por hacer","sprint":"Sprint 1"},
     {"title":"Armar el primer release","type":"story","priority":"medium","column":"Backlog"}
   ]
 }'::jsonb),

(NULL, 'Kanban simple', 'Tablero continuo sin sprints. Ideal para soporte o personal.', '📋', '#34d399', 'kanban', 'general', TRUE,
 '{
   "columns":[
     {"name":"Pendientes","color":"#94a3b8","is_done":false},
     {"name":"En curso","color":"#0ea5e9","is_done":false},
     {"name":"Bloqueado","color":"#ef4444","is_done":false},
     {"name":"Listo","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"urgente","color":"#ef4444"},
     {"name":"idea","color":"#a78bfa"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"Primera tarea","type":"task","priority":"medium","column":"Pendientes"}
   ]
 }'::jsonb),

(NULL, 'Bug tracker', 'Seguimiento de bugs con estados de triage, fix, verify.', '🐞', '#ef4444', 'kanban', 'engineering', TRUE,
 '{
   "columns":[
     {"name":"Triage","color":"#f59e0b","is_done":false},
     {"name":"Confirmado","color":"#eab308","is_done":false},
     {"name":"En fix","color":"#3b82f6","is_done":false},
     {"name":"Verificar","color":"#a855f7","is_done":false},
     {"name":"Cerrado","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"crítico","color":"#dc2626"},
     {"name":"regresión","color":"#f97316"},
     {"name":"p1","color":"#ef4444"},
     {"name":"p2","color":"#f59e0b"},
     {"name":"p3","color":"#64748b"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"Bug de ejemplo","type":"bug","priority":"high","column":"Triage"}
   ]
 }'::jsonb),

(NULL, 'Lanzamiento de producto', 'Plan de 6 semanas para launch: investigación, build, GTM.', '🚀', '#f472b6', 'scrum', 'product', TRUE,
 '{
   "columns":[
     {"name":"Research","color":"#a78bfa","is_done":false},
     {"name":"Design","color":"#f472b6","is_done":false},
     {"name":"Build","color":"#3b82f6","is_done":false},
     {"name":"Launch","color":"#f59e0b","is_done":false},
     {"name":"Post-launch","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"discovery","color":"#a78bfa"},
     {"name":"ui","color":"#f472b6"},
     {"name":"api","color":"#3b82f6"},
     {"name":"gtm","color":"#f59e0b"}
   ],
   "sprints":[
     {"name":"Sprint Discovery","goal":"Research + especificación","status":"planned","starts_at_offset":0,"ends_at_offset":14},
     {"name":"Sprint Build 1","goal":"MVP vertical","status":"planned","starts_at_offset":14,"ends_at_offset":28},
     {"name":"Sprint Launch","goal":"Lanzamiento y marketing","status":"planned","starts_at_offset":28,"ends_at_offset":42}
   ],
   "tickets":[
     {"title":"Definir ICP","type":"task","priority":"high","column":"Research","sprint":"Sprint Discovery"},
     {"title":"Entrevistas con early adopters","type":"task","priority":"high","column":"Research","sprint":"Sprint Discovery"},
     {"title":"Wireframes hi-fi","type":"task","priority":"medium","column":"Design"},
     {"title":"Definir precios","type":"task","priority":"medium","column":"Research"},
     {"title":"Build landing page","type":"task","priority":"high","column":"Build","sprint":"Sprint Build 1"}
   ]
 }'::jsonb),

(NULL, 'Marketing mensual', 'Calendario editorial + campañas + métricas.', '📣', '#0ea5e9', 'kanban', 'marketing', TRUE,
 '{
   "columns":[
     {"name":"Ideas","color":"#a78bfa","is_done":false},
     {"name":"En producción","color":"#3b82f6","is_done":false},
     {"name":"Programado","color":"#f59e0b","is_done":false},
     {"name":"Publicado","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"instagram","color":"#ec4899"},
     {"name":"email","color":"#0ea5e9"},
     {"name":"blog","color":"#22c55e"},
     {"name":"paid","color":"#f59e0b"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"Calendario editorial del mes","type":"task","priority":"high","column":"Ideas"},
     {"title":"Newsletter mensual","type":"task","priority":"medium","column":"Ideas"}
   ]
 }'::jsonb),

(NULL, 'Hogar y familia', 'Proyecto personal: compras, mantenimiento, viajes.', '🏡', '#22c55e', 'kanban', 'personal', TRUE,
 '{
   "columns":[
     {"name":"Ideas","color":"#a78bfa","is_done":false},
     {"name":"Esta semana","color":"#3b82f6","is_done":false},
     {"name":"En curso","color":"#0ea5e9","is_done":false},
     {"name":"Hecho","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"compras","color":"#f59e0b"},
     {"name":"mantenimiento","color":"#64748b"},
     {"name":"viaje","color":"#0ea5e9"},
     {"name":"familia","color":"#f472b6"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"Lista de supermercado","type":"task","priority":"medium","column":"Esta semana"},
     {"title":"Revisar detector de humo","type":"task","priority":"low","column":"Ideas"}
   ]
 }'::jsonb),

(NULL, 'OKRs trimestrales', 'Objetivos y resultados clave del trimestre.', '🎯', '#f59e0b', 'timeline', 'strategy', TRUE,
 '{
   "columns":[
     {"name":"Drafts","color":"#64748b","is_done":false},
     {"name":"Aprobados","color":"#3b82f6","is_done":false},
     {"name":"En ejecución","color":"#0ea5e9","is_done":false},
     {"name":"Cerrado","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"O1","color":"#f59e0b"},
     {"name":"O2","color":"#a78bfa"},
     {"name":"KR","color":"#0ea5e9"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"O1 — Crecer MAUs 20%","type":"epic","priority":"high","column":"Aprobados"},
     {"title":"KR1 — Mejorar onboarding","type":"story","priority":"high","column":"Drafts"}
   ]
 }'::jsonb);
