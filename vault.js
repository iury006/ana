window.ANA_VAULT = {
  // Palavra de segurança fixa (validada automaticamente sem digitar)
  SECURITY_WORD: "COLOQUE_AQUI_A_SUA_PALAVRA_FIXA",

  // Gatilho por voz
  WAKE_WORD: /\bana\b/i,

  // Banco de respostas local, seguro e humano (sem API externa instável)
  ENTRIES: [
    {
      keys: ["oi", "ola", "bom dia", "boa tarde", "boa noite", "e ai", "e aí"],
      replies: [
        "Oi! Estou por aqui. O que você precisa?",
        "Olá! Pode falar, como eu te ajudo hoje?"
      ]
    },
    {
      keys: ["tudo bem", "como voce esta", "como você está", "como vai"],
      replies: [
        "Tudo certo por aqui, obrigada por perguntar. E com você?",
        "Tudo bem! Pronta para te acompanhar."
      ]
    },
    {
      keys: ["horas", "que horas sao", "que horas são"],
      replies: ["__TIME__"]
    },
    {
      keys: ["data", "que dia e hoje", "que dia é hoje"],
      replies: ["__DATE__"]
    },
    {
      keys: ["piada", "conta uma piada"],
      replies: [
        "Por que o átomo não confia em ninguém? Porque ele compõe tudo, até as mentiras.",
        "Qual elemento químico adora fofoca? O tântalo — não, esse é só teimoso mesmo."
      ]
    },
    {
      keys: ["obrigado", "obrigada", "valeu"],
      replies: [
        "Sempre às ordens!",
        "Imagina, precisando é só chamar."
      ]
    }
  ],

  FALLBACKS: [
    "Entendi o que você disse, mas não tenho esse assunto no meu banco local. Quer reformular?",
    "Posso ajudar com conversa do dia a dia, horas, data ou ideias rápidas — o que você quer ver?"
  ]
};
