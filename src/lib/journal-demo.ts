import type { ArxivPaper } from './arxiv';

// Direction 2 prototype: a labeled archive edition, not a live arXiv drop.
const archive = [
  ['2501.12948', 'DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning', 'DeepSeek-AI', 'cs.CL', '2025-01-22', 'We explore the potential of large language models to develop reasoning capabilities through reinforcement learning. DeepSeek-R1-Zero demonstrates that reasoning behaviors can emerge from large-scale reinforcement learning without supervised fine-tuning as a preliminary step. DeepSeek-R1 incorporates cold-start data and multi-stage training to improve reasoning performance and readability.'],
  ['2404.19756', 'KAN: Kolmogorov–Arnold Networks', 'Ziming Liu, Yixuan Wang, Sachin Vaidya et al.', 'cs.LG', '2024-04-30', 'Inspired by the Kolmogorov–Arnold representation theorem, KANs offer an alternative to multilayer perceptrons. Learnable activation functions on edges replace fixed activations on nodes, opening new possibilities for accuracy and interpretability.'],
  ['2412.08821', 'Large Concept Models: Language Modeling in a Sentence Representation Space', 'LCM Team, Loïc Barrault et al.', 'cs.CL', '2024-12-11', 'A language model that reasons at a higher level of abstraction. Instead of predicting the next token, the model predicts the next concept in an embedding space, decoupling reasoning from any particular language or modality.'],
  ['2406.17557', 'The FineWeb Datasets: Decanting the Web for the Finest Text Data at Scale', 'Guilherme Penedo, Hynek Kydlíček et al.', 'cs.CL', '2024-06-25', 'An exploration of the choices involved in building large-scale web datasets for language model pretraining, with open data and reproducible filtering pipelines.'],
  ['2401.04088', 'Mixtral of Experts', 'Albert Q. Jiang, Alexandre Sablayrolles et al.', 'cs.LG', '2024-01-08', 'A sparse mixture-of-experts language model routes each token through a subset of its parameters, combining large model capacity with an efficient inference budget.'],
  ['2304.02643', 'Segment Anything', 'Alexander Kirillov, Eric Mintun et al.', 'cs.CV', '2023-04-05', 'A promptable segmentation model and a large-scale dataset enable a new approach to image segmentation, with strong zero-shot transfer to new image distributions and tasks.'],
  ['2407.04620', 'Learning to (Learn at Test Time): RNNs with Expressive Hidden States', 'Yu Sun, Xinhao Li et al.', 'cs.LG', '2024-07-05', 'A new class of sequence modeling layers treats the hidden state as a machine learning model and the update rule as self-supervised learning.'],
  ['2312.00752', 'Mamba: Linear-Time Sequence Modeling with Selective State Spaces', 'Albert Gu, Tri Dao', 'cs.LG', '2023-12-01', 'Input-dependent selective state spaces address limitations of prior subquadratic models while enabling efficient hardware-aware sequence processing.'],
  ['2010.11929', 'An Image is Worth 16x16 Words: Transformers for Image Recognition at Scale', 'Alexey Dosovitskiy et al.', 'cs.CV', '2020-10-22', 'A pure transformer applied directly to sequences of image patches performs well on image classification when pretrained on large amounts of data.'],
] as const;

export const journalPapers: ArxivPaper[] = archive.map(([shortId, title, authors, category, published, summary]) => ({
  id: `https://arxiv.org/abs/${shortId}`, shortId, title, summary,
  authors: authors.split(', '), category, published, updated: published,
  links: [], pdfLink: `https://arxiv.org/pdf/${shortId}`,
}));
