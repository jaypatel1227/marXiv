// Direction 3 prototype: real arXiv papers, curated as an explicit demo collection.
export interface DeckPaper {
  id: string;
  title: string;
  authors: string;
  category: string;
  topic: string;
  year: string;
  summary: string;
  color: string;
  minutes: number;
}

export const demoPapers: DeckPaper[] = [
  { id: '2404.16130', title: 'KAN: Kolmogorov–Arnold Networks', authors: 'Ziming Liu, Yixuan Wang, Sachin Vaidya et al.', category: 'cs.LG', topic: 'Neural architectures', year: '2024', color: 'peach', minutes: 24, summary: 'Inspired by the Kolmogorov–Arnold representation theorem, we propose Kolmogorov–Arnold Networks (KANs) as promising alternatives to Multi-Layer Perceptrons. While MLPs have fixed activation functions on nodes, KANs have learnable activation functions on edges. A simple change in where learning happens opens up a different trade-off between accuracy and interpretability.' },
  { id: '2312.00752', title: 'Mamba: Linear-Time Sequence Modeling with Selective State Spaces', authors: 'Albert Gu and Tri Dao', category: 'cs.LG', topic: 'Sequence modeling', year: '2023', color: 'sage', minutes: 32, summary: 'Foundation models are almost universally based on the Transformer architecture. We introduce a new class of selective state space models that can selectively propagate or forget information along the sequence length. Mamba achieves fast inference and linear scaling in sequence length.' },
  { id: '2305.18290', title: 'Direct Preference Optimization: Your Language Model is Secretly a Reward Model', authors: 'Rafael Rafailov, Archit Sharma, Eric Mitchell et al.', category: 'cs.LG', topic: 'Alignment', year: '2023', color: 'lilac', minutes: 19, summary: 'We introduce Direct Preference Optimization, a simple classification objective that directly optimizes a language model to satisfy preferences without explicit reward modeling or reinforcement learning. DPO is stable, performant, and computationally lightweight.' },
  { id: '2405.04434', title: 'xLSTM: Extended Long Short-Term Memory', authors: 'Maximilian Beck, Korbinian Pöppel, Markus Spanring et al.', category: 'cs.LG', topic: 'Neural architectures', year: '2024', color: 'butter', minutes: 27, summary: 'How far can we get in language modeling with recurrent neural networks? We extend the original LSTM with exponential gating and new memory structures, yielding a family of models that scales competitively with contemporary Transformers and state space models.' },
  { id: '2205.14135', title: 'FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness', authors: 'Tri Dao, Daniel Y. Fu, Stefano Ermon et al.', category: 'cs.LG', topic: 'Efficient learning', year: '2022', color: 'blue', minutes: 22, summary: 'We propose FlashAttention, an IO-aware exact attention algorithm that uses tiling to reduce the number of memory reads and writes between GPU high bandwidth memory and on-chip SRAM. FlashAttention trains Transformers faster than existing baselines.' },
  { id: '1706.03762', title: 'Attention Is All You Need', authors: 'Ashish Vaswani, Noam Shazeer, Niki Parmar et al.', category: 'cs.CL', topic: 'Foundations', year: '2017', color: 'peach', minutes: 21, summary: 'We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely. The model is more parallelizable and requires significantly less time to train.' },
  { id: '2309.06180', title: 'Efficient Memory Management for Large Language Model Serving with PagedAttention', authors: 'Woosuk Kwon, Zhuohan Li, Siyuan Zhuang et al.', category: 'cs.LG', topic: 'Efficient learning', year: '2023', color: 'sage', minutes: 25, summary: 'PagedAttention is an attention algorithm inspired by virtual memory and paging in operating systems. Built on top of it, vLLM achieves high throughput serving of large language models while reducing wasted memory.' },
  { id: '2106.09685', title: 'LoRA: Low-Rank Adaptation of Large Language Models', authors: 'Edward J. Hu, Yelong Shen, Phillip Wallis et al.', category: 'cs.CL', topic: 'Efficient learning', year: '2021', color: 'lilac', minutes: 18, summary: 'LoRA freezes the pre-trained model weights and injects trainable rank decomposition matrices into each layer of the Transformer architecture, greatly reducing the number of trainable parameters for downstream tasks.' },
  { id: '2006.11239', title: 'Denoising Diffusion Probabilistic Models', authors: 'Jonathan Ho, Ajay Jain and Pieter Abbeel', category: 'cs.LG', topic: 'Generative models', year: '2020', color: 'butter', minutes: 26, summary: 'We present high quality image synthesis results using diffusion probabilistic models, a class of latent variable models inspired by considerations from nonequilibrium thermodynamics.' },
];

export const demoShelf = {
  '2312.00752': { status: 'reading', progress: 42 },
  '2205.14135': { status: 'queue', progress: 0 },
  '1706.03762': { status: 'done', progress: 100 },
  '2106.09685': { status: 'queue', progress: 0 },
} as const;
