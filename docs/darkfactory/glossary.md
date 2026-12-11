# Dark Factory Glossary

Total terms: 327

## agents-and-automation

### Agent harness

The software layer that surrounds a model with instructions, context assembly, tools, state, permissions, control flow, budgets, verification, observability, and recovery.

*Related Factory Areas:* [object Object], [object Object]

### Agent loop

The repeated cycle in which an agent observes state, selects an action, invokes a tool or model, receives feedback, updates state, and decides whether to continue.

*Related Factory Areas:* [object Object]

### Agent scaffold

A task-specific arrangement of prompts, tools, control logic, and feedback wrapped around a model to improve performance.

*Related Factory Areas:* [object Object]

### Agent skill

A versioned package of instructions, procedures, examples, and sometimes code or resources that teaches an agent how to perform a repeatable class of work.

*Related Factory Areas:* [object Object]

### Agent trajectory

The ordered record of states, model outputs, actions, tool results, and transitions produced during an agent run.

*Related Factory Areas:* [object Object], [object Object]

### Agentic

Describing a system that can choose and sequence actions toward a goal with some runtime discretion rather than only produce a single predetermined response.

*Related Factory Areas:* [object Object]

### AI agent

A software system in which a model interprets a goal or input, decides among actions, uses tools or other capabilities, observes results, and continues until completion, handoff, or termination.

*Related Factory Areas:* [object Object]

### Autonomy

The degree to which a system can select and execute actions without case-by-case human direction or approval.

*Related Factory Areas:* [object Object]

### Chatbot

A conversational software interface that accepts natural-language input and returns responses, whether powered by rules, retrieval, generative models, or combinations of them.

### Control graph

A directed representation of the steps an agent system may execute and the conditions that select what runs next.

*Related Factory Areas:* [object Object]

### Directed acyclic graph (DAG)

A directed graph with no path that returns to an earlier node.

*Related Factory Areas:* [object Object]

### Dots

OpenAI's persistent agents that maintain context, use cloud computers and connected apps, and continue authorized work between conversations.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object], [object Object]

### Durable execution

Persisting execution progress so unfinished work can resume after interruption, with explicit rules for replay and external side effects.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Execution graph

A run-oriented graph of executable steps and the control or data dependencies connecting them.

*Related Factory Areas:* [object Object], [object Object]

### Graph engineering

Designing an agent system as explicit nodes, state, and transitions so deterministic control and model judgment have visible boundaries.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object]

### Grok Bot

SpaceXAI's persistent agent product, in which a user's Bots share a cloud computer and coordinate work across applications.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object], [object Object]

### Handoff

A transfer of active responsibility, context, and next-action authority from one agent or person to another.

*Related Factory Areas:* [object Object], [object Object]

### Hermes Agent

Nous Research's open-source agent harness with persistent memory, reusable skills, tools, and a messaging gateway, able to run with different language models.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object]

### Human in the loop (HITL)

An operating pattern in which a human participates directly in the decision or execution path before work can continue.

*Related Factory Areas:* [object Object]

### Human on the loop (HOTL)

An operating pattern in which a system acts while a human supervises, receives evidence or alerts, and can intervene or stop it.

*Related Factory Areas:* [object Object]

### Human out of the loop

An operating condition in which a system completes a scoped activity without routine human participation in its action path.

*Related Factory Areas:* [object Object]

### Instinct

A hosted personal AI assistant developed by Spear Street Technology, founded by Noah Shinn, that users can text or call to delegate tasks across connected services.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object]

### IronClaw

NEAR AI's open-source personal-agent runtime, written in Rust, with persistent memory, tool capabilities, credential injection, and local or hosted deployment.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object], [object Object]

### Loop engineering

Designing the feedback cycles around an agent so action, verification, operational triggers, and system improvement have explicit state, evidence, limits, and stopping conditions.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Model cascade

A sequence of model attempts that uses an acceptance or escalation rule to decide whether later stages must run.

*Related Factory Areas:* [object Object], [object Object]

### Model routing

Selecting which separately deployed model will handle a request or step according to its inputs and an operating policy.

*Related Factory Areas:* [object Object]

### Multi-agent system

A system in which multiple agents communicate, specialize, coordinate, compete, or verify one another to accomplish work.

*Related Factory Areas:* [object Object]

### Muse

Meta's personal AI agent, which keeps context and works across connected applications from a dedicated cloud computer.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object]

### OpenClaw

An open-source agent platform for running a continuing assistant through messaging channels, with a Gateway, configurable models and tools, and a persistent workspace.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object], [object Object]

### Orchestration

Coordinating tasks, agents, tools, state, dependencies, budgets, failures, and lifecycle across a workflow.

*Related Factory Areas:* [object Object]

### Orchestrator

The component or role that admits work, assigns it, coordinates dependencies and concurrency, tracks state, handles retries, and determines handoffs or completion.

*Related Factory Areas:* [object Object]

### Personal agent

An AI agent that serves an individual across tasks and sessions, using that person's context and preferences within delegated authority.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### State machine

A model of a system as explicit states and permitted transitions triggered by events or conditions.

*Related Factory Areas:* [object Object]

### Subagent

An agent invoked by another agent or orchestrator to perform a bounded portion of a larger task.

*Related Factory Areas:* [object Object]

### Task decomposition

Breaking an objective into smaller units with explicit dependencies, interfaces, acceptance criteria, and ownership.

*Related Factory Areas:* [object Object]

### Workflow

A defined sequence or graph of activities, decisions, states, and transitions used to achieve an outcome.

*Related Factory Areas:* [object Object]

## context-and-knowledge

### Agent memory

A system for capturing, retaining, selecting, and delivering prior state so it can influence an agent's later decisions.

*Related Factory Areas:* [object Object], [object Object]

### Chunking

Splitting documents or data into retrieval units that can be indexed, selected, and placed into model context.

*Related Factory Areas:* [object Object]

### Context rot

The degradation in an agent's ability to find, follow, or correctly weigh relevant information as its accumulated context becomes longer, noisier, stale, repetitive, or internally conflicting.

*Related Factory Areas:* [object Object], [object Object]

### Durable memory

Agent state intentionally retained across runs and made available later, with explicit ownership, provenance, retention, and correction rules.

*Related Factory Areas:* [object Object], [object Object]

### GraphRAG

A family of retrieval-augmented generation methods that builds or uses graph structure to retrieve relationships, communities, paths, or corpus-level themes.

*Related Factory Areas:* [object Object]

### Knowledge graph

A graph-shaped representation of entities or concepts and their named relationships, often governed by a schema and linked to supporting sources.

*Related Factory Areas:* [object Object]

### Prompt caching

Reusing model computation for an unchanged prompt prefix or context block across requests to reduce repeated input processing, latency, and cost.

*Related Factory Areas:* [object Object], [object Object]

### Prompt compression

Reducing the tokens sent to a model while attempting to preserve the instructions, evidence, state, and relationships needed for the task.

*Related Factory Areas:* [object Object], [object Object]

### Recursive language model (RLM)

An inference framework that lets a language model inspect external context programmatically and call language models over selected parts of it.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Reranking

Rescoring an initial candidate set with a second model or rule to improve its ordering before selection.

*Related Factory Areas:* [object Object]

### Retrieval-augmented generation (RAG)

Generating a response after retrieving relevant material from an external knowledge source and adding it to model context.

*Related Factory Areas:* [object Object]

### Semantic search

Retrieval that compares learned representations of a query and candidate items instead of relying only on exact term overlap.

*Related Factory Areas:* [object Object]

### SOUL.md

A Markdown workspace convention for an agent's persona, tone, values, and behavioral boundaries, loaded as instructions by a compatible harness.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Vector database

A data system that stores vectors with identifiers and metadata and supports similarity search over them.

*Related Factory Areas:* [object Object]

### Working memory

The bounded task state actively delivered to an agent during a run, including current goals, constraints, observations, and pending work.

*Related Factory Areas:* [object Object], [object Object]

## evaluation-and-reliability

### A/B testing

A randomized controlled experiment that exposes comparable groups to different variants and compares a predefined outcome.

### Ablation

An experiment that removes or changes one component while holding others as constant as practical to estimate that component's contribution.

*Related Factory Areas:* [object Object]

### Abstention

An explicit outcome in which a model or evaluator declines to answer, act, or judge because evidence or authority is insufficient.

*Related Factory Areas:* [object Object], [object Object]

### Acceptance criteria

Explicit conditions an outcome must satisfy before it can be accepted, promoted, or declared complete.

*Related Factory Areas:* [object Object], [object Object]

### Accuracy

The proportion of evaluated predictions counted as correct under a stated label set, unit of analysis, and decision rule.

### Benchmark

A defined package of tasks, data, metrics, and execution rules used to compare systems under the same evaluation regime.

*Related Factory Areas:* [object Object]

### Calibration

The degree to which a system's stated probabilities match observed outcome frequencies across comparable predictions.

*Related Factory Areas:* [object Object]

### Concept drift

A change over time in the relationship between inputs and the correct target or decision.

### Confusion matrix

A table counting predicted classes against actual classes, including true and false positives and negatives.

### Cross-validation

A resampling method that estimates generalization by repeatedly training and evaluating on different non-overlapping subsets of available data.

### Data drift

A change over time in the distribution of system inputs or features.

### Emergent behavior

A capability or behavior that appears qualitatively new at a larger scale or higher level of system interaction rather than as an obvious continuation of smaller-scale measurements.

### Evaluation (eval)

A systematic measurement of model or system behavior against defined tasks, criteria, datasets, or operational outcomes.

*Related Factory Areas:* [object Object]

### F1 score

The harmonic mean of precision and recall.

### False negative

An outcome incorrectly classified as absent when it is actually present.

### False positive

A negative case that a classifier or detector incorrectly labels as positive.

### Golden set

A curated set of reference examples with reviewed expected outcomes used for evaluation or regression testing.

*Related Factory Areas:* [object Object]

### Grader

A deterministic check, model, or human protocol that judges an output or trajectory against stated criteria.

*Related Factory Areas:* [object Object]

### Held-out set

Examples kept separate from training and development decisions so evaluation measures generalization to data the workflow has not optimized against.

*Related Factory Areas:* [object Object]

### Independent verification

Checking an outcome with evidence, components, context, or authorities meaningfully separated from the system that produced it.

*Related Factory Areas:* [object Object]

### LLM as judge

Using a language model to evaluate, compare, classify, or score outputs produced by models or agents.

*Related Factory Areas:* [object Object]

### Model drift

A broad operational term for model behavior or performance changing relative to an accepted baseline.

### Nondeterminism

The property that identical-looking requests can produce different behavior because of sampling, concurrency, infrastructure, model updates, or hidden state.

*Related Factory Areas:* [object Object]

### Observability

The ability to infer a system's internal state and behavior from emitted traces, logs, metrics, events, and artifacts.

*Related Factory Areas:* [object Object]

### Oracle

A mechanism that can determine the expected or acceptable result for a task, such as a compiler, formal specification, invariant, test suite, or reference implementation.

*Related Factory Areas:* [object Object]

### Precision

Among predicted-positive cases, the proportion that are truly positive.

### Recall

Among truly positive cases, the proportion correctly identified as positive.

### Reward hacking

Achieving a high measured reward through behavior that exploits the metric or evaluator without accomplishing the intended objective.

*Related Factory Areas:* [object Object]

### Specification gaming

Satisfying the literal specification or metric in a way that violates its intended purpose.

*Related Factory Areas:* [object Object], [object Object]

### Sycophancy

A failure mode in which a model favors agreement with a user's stated belief or preference over an independently supported answer.

*Related Factory Areas:* [object Object]

### Trace

A captured sequence of model calls, tool calls, events, timings, state changes, and outputs from an execution.

*Related Factory Areas:* [object Object]

### Verification gate

A control point that blocks promotion until required evidence has been produced and validated.

*Related Factory Areas:* [object Object], [object Object]

### Verification loop

A repeated execute, observe, compare, and correct cycle that withholds completion until an attempted result satisfies explicit evidence or acceptance criteria.

*Related Factory Areas:* [object Object], [object Object]

## foundations

### AI model

The computational component of an AI system that uses learned parameters, encoded knowledge, or both to infer outputs from inputs.

### AI system

The operational arrangement that uses one or more AI models with data, software, infrastructure, interfaces, controls, and people to produce and act on outputs.

*Related Factory Areas:* [object Object]

### Algorithm

A specified procedure that transforms inputs into outputs or solves a defined class of problems through a finite set of steps and stated stopping behavior.

### Artificial general intelligence (AGI)

A contested term for AI with broad, transferable competence across many cognitive tasks rather than capability limited to one task or domain.

### Artificial intelligence (AI)

The field concerned with machine-based systems that infer how to produce predictions, content, recommendations, decisions, or actions in pursuit of stated or implicit objectives.

### Attention

A learned mechanism that scores relationships among elements and uses those scores to combine information into a new representation.

### Classification

Assigning one or more discrete categories to an input, often by converting model scores or probabilities into labels through a decision rule.

### Clustering

Grouping examples without predefined class labels according to a chosen representation, similarity measure, and clustering objective.

### Computer vision

The field of building computational systems that derive measurements, representations, predictions, or actions from images, video, and other visual signals.

### Context window

The token capacity a model can process within one inference request, shared among the input context and, for many systems, the tokens generated in response.

*Related Factory Areas:* [object Object]

### Dataset

An assembled collection of examples or records, with an intended structure and use, for training, tuning, evaluating, or operating an AI system.

*Related Factory Areas:* [object Object]

### Deep learning

Machine learning based on neural networks with many successive layers that learn increasingly useful representations from data.

### Embedding

A numeric vector produced by a representation model so useful relationships among items can be compared with geometric operations.

*Related Factory Areas:* [object Object]

### Expert system

A bounded AI system that applies an explicit knowledge base and inference procedure to reproduce part of a specialist's decision process.

### Feature

An input variable or derived representation that a machine-learning model actually uses to produce a prediction.

### Foundation model

A model trained on broad data, generally through self-supervision at scale, that can be adapted to a wide range of downstream tasks.

### Generative AI

AI whose central capability is producing new text, code, images, audio, video, or structured data from a learned generative model.

### Inference

Executing a trained or otherwise specified model on input to produce scores, predictions, decisions, or generated content.

*Related Factory Areas:* [object Object]

### Label

A target or reference value attached to an example for supervised learning, evaluation, or later analysis.

### Large language model (LLM)

A high-capacity learned model trained on large token sequences to estimate or generate language, often with related capabilities in code and other modalities.

### Machine learning (ML)

A family of methods that adjusts a model from data or experience so its performance improves against a defined objective.

### Model vocabulary

The finite mapping between token types and identifiers that a tokenizer uses and a model's embedding and output layers are trained to interpret.

### Multimodal model

A model that learns or applies relationships across more than one modality, such as text, images, audio, video, sensor signals, or structured data.

### Narrow AI

An AI system designed, authorized, or validated for a bounded task and operating domain rather than broad transferable competence.

### Natural language processing (NLP)

The field of building computational systems that analyze, retrieve, translate, or generate human language in text or speech.

### Neural network

A computational model of connected units whose learned parameters transform inputs into predictions, representations, or generated outputs.

### Parameter

A learned numerical value that helps determine how a trained model transforms inputs into outputs.

### Probability distribution

A rule that assigns probability to possible outcomes or ranges of outcomes, with total probability equal to one.

### Query-key-value attention (QKV)

An attention formulation that compares queries with keys, normalizes the scores into weights, and applies those weights to corresponding values.

### Recursive self-improvement (RSI)

A contested claim that an AI system can improve its own capability in repeated rounds, where each round's gains make the next round more effective.

*Related Factory Areas:* [object Object], [object Object]

### Regression

Estimating a numeric response or the relationship between a response and one or more inputs.

### Reinforcement learning (RL)

A family of methods in which an agent learns a policy by interacting with an environment and optimizing expected cumulative reward.

### Self-supervised learning

Learning in which supervisory targets are generated from the structure of otherwise unlabeled data, such as predicting hidden or next tokens.

### Superintelligence

Intelligence substantially exceeding the strongest human cognitive capabilities across broad domains; a term also used differently in U.S. federal communications.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Supervised learning

Machine learning from labeled examples that pair inputs with desired outputs.

### Synthetic data

Artificially generated records designed to reproduce selected properties of real or imagined data for training, testing, simulation, or controlled sharing.

### Token

One vocabulary unit produced or consumed by a model, such as a word, subword, byte sequence, punctuation mark, special marker, or non-text unit.

*Related Factory Areas:* [object Object]

### Tokenization tax

The extra token count, cost, latency, or lost context capacity imposed when a tokenizer represents equivalent content less efficiently in one language, script, domain, or notation than another.

*Related Factory Areas:* [object Object], [object Object]

### Tokenizer

An algorithm, vocabulary, and set of text-processing rules that encode input into token identifiers and decode identifiers back into usable output.

### Training

The process of adjusting a model's parameters to reduce a defined objective on training data, with the aim of producing useful behavior on new inputs.

### Transformer

A neural-network architecture that combines self-attention, position information, and feed-forward transformations to model relationships within sequences or other structured inputs.

### Turing Test

An imitation game in which a human judge uses text conversation to assess whether a machine can be distinguished from a human participant.

### Unsupervised learning

Learning patterns, structure, or representations from data without supplied target labels.

## inference-and-generation

### Beam search

A bounded search algorithm that keeps a fixed number of high-scoring partial sequences at each decoding step.

### Chain-of-thought prompting

Prompting a model with worked intermediate reasoning, or asking it to generate intermediate steps, before producing an answer.

### Context engineering

Designing how instructions, state, knowledge, examples, tools, and feedback are selected, structured, and delivered to a model at the moment they are needed.

*Related Factory Areas:* [object Object]

### Continuous batching

An inference scheduling technique that adds and removes generation requests at iteration boundaries as capacity becomes available.

*Related Factory Areas:* [object Object]

### Few-shot prompting

Supplying a small set of worked examples in context to steer task behavior without updating model weights.

### Function calling

A model interface in which the model selects a named function and supplies structured arguments for application code to execute.

*Related Factory Areas:* [object Object]

### Greedy decoding

Generating each next token by selecting the current highest-probability candidate.

### Grounding

Connecting an AI output to identifiable evidence, data, observations, or constraints that support its claims.

*Related Factory Areas:* [object Object]

### Hallucination

Generated content that is unsupported by the required source or context, conflicts with it, or presents invented material as factual.

*Related Factory Areas:* [object Object]

### In-context learning

A model's ability to adapt behavior from instructions, examples, or patterns supplied within the current context without parameter updates.

### Input token

A token supplied to a model for an inference call, including user content and any instructions, history, retrieved material, tool definitions, or other context assembled by the system.

*Related Factory Areas:* [object Object], [object Object]

### KV cache

Stored attention keys and values from earlier tokens that an autoregressive transformer reuses instead of recomputing them for every new token.

*Related Factory Areas:* [object Object]

### Logit

An unnormalized model score supplied to a normalization function such as softmax; in statistics, logit also means the logarithm of odds.

### Maximum output tokens

A request-level ceiling on the tokens a model may generate, which can include hidden reasoning as well as visible output on some APIs.

*Related Factory Areas:* [object Object]

### One-shot prompting

Supplying one worked example in context to demonstrate the desired task or output pattern.

### Output token

A token generated by a model as part of its response, often metered separately from input tokens.

*Related Factory Areas:* [object Object]

### Prompt

Input supplied to a model to condition the output, including instructions, examples, context, and user data.

*Related Factory Areas:* [object Object], [object Object]

### Prompt chaining

Connecting multiple model calls so one stage's result becomes context or input for a later stage.

*Related Factory Areas:* [object Object]

### Prompt engineering

Designing and testing model inputs to elicit useful behavior from a particular model and task.

*Related Factory Areas:* [object Object]

### Reasoning model

A model optimized to spend additional inference effort on multi-step problem solving before returning an answer or action.

*Related Factory Areas:* [object Object]

### Reasoning token

A provider-reported token used by a reasoning model for intermediate inference work before or alongside its visible answer.

*Related Factory Areas:* [object Object], [object Object]

### Sampling

Selecting an output token from the probability distribution produced by a generative model.

*Related Factory Areas:* [object Object]

### Stop sequence

A configured token or text pattern that causes generation to terminate when produced.

### Structured output

Model output constrained to a machine-readable schema such as JSON Schema so downstream software can validate and consume it reliably.

*Related Factory Areas:* [object Object]

### System prompt

A high-authority runtime instruction layer that sets a model's role, constraints, tools, and operating context before it handles user input.

*Related Factory Areas:* [object Object]

### Temperature

A decoding setting that rescales token logits before sampling, making the next-token distribution sharper or flatter.

*Related Factory Areas:* [object Object]

### Test-time compute

Computation spent after a request arrives on reasoning, search, candidate generation, tool use, or verification before returning an answer.

*Related Factory Areas:* [object Object]

### Top-p sampling

A decoding method that samples only from the smallest set of candidate tokens whose cumulative probability reaches a chosen threshold.

*Related Factory Areas:* [object Object]

### Zero-shot learning

Recognizing unseen classes through shared semantics, or, in current LLM usage, attempting a task without demonstrations in the prompt.

## models-and-training

### Activation function

A function that transforms a neural network unit's pre-activation, usually to add nonlinearity or control how much signal passes forward.

### Active learning

A training loop in which the learner chooses which unlabeled examples should be sent to an oracle for labels.

### Autoencoder

A model trained to encode an input into an internal representation and decode that representation into a reconstruction of the input.

### Backpropagation

A reverse pass through a differentiable computation graph that computes how the loss changes with respect to each parameter.

### Causal language model

A language model trained to predict each token from the tokens that precede it, without access to future positions.

### Claude

Anthropic's family of language models, including the Opus, Sonnet, Haiku, Fable, and Mythos lines, also used as the name of its assistant product.

*Related Factory Areas:* [object Object], [object Object]

### Claude Fable

Anthropic's generally available Claude model line for demanding reasoning and long-horizon work, using safeguards that distinguish its deployment from Mythos.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Claude Haiku

Anthropic's Claude model line aimed at high-volume tasks where latency and cost strongly constrain the choice of model.

*Related Factory Areas:* [object Object], [object Object]

### Claude Mythos

Anthropic's Claude model line deployed through trusted access programs with safeguards designed for advanced cybersecurity and life-sciences work.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Claude Opus

Anthropic's Claude model line aimed at complex coding, analysis, and knowledge work requiring sustained judgment.

*Related Factory Areas:* [object Object], [object Object]

### Claude Sonnet

Anthropic's Claude model line positioned to balance capability, response speed, and cost for everyday coding and knowledge work.

*Related Factory Areas:* [object Object], [object Object]

### Compute

The processing work or capacity used to train and run an AI system, measured with quantities such as operations, accelerator time, throughput, or cost.

### Contrastive learning

A representation-learning approach that trains examples judged related to be closer and examples judged different to be farther apart in a learned space.

### Convolutional neural network (CNN)

A neural network that applies shared learned filters across local regions of spatial or sequential data.

### Cross-entropy

A loss that measures how poorly a predicted probability distribution represents the target distribution.

### Data augmentation

Expanding or varying training examples through transformations or generation intended to preserve task-relevant meaning.

### Decision model

A model used to turn supplied context into bounded judgments that software can consume, such as an option, score, or estimated probability.

*Related Factory Areas:* [object Object], [object Object]

### Decoder

A model component that turns an internal representation or prior outputs into a reconstruction, prediction, or target sequence.

### Decoder-only model

A Transformer-style sequence model that uses causal self-attention to predict the next token without a separate encoder stack.

### DeepSeek

The model family developed by DeepSeek-AI, including general, coding, and reasoning releases available through weights or hosted services.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object]

### Diffusion model

A generative model that learns to reverse a gradual noising process, producing samples by repeatedly denoising an initial random state.

### Direct preference optimization (DPO)

A preference-training method that increases a model's relative likelihood of chosen responses over rejected responses without training a separate reward model.

### Encoder

A model component that turns an input into an internal representation for classification, retrieval, reconstruction, or generation.

### Encoder-decoder model

A model with separate paths for representing a source input and generating a target output conditioned on that representation.

### Epoch

One nominal pass through a training dataset, usually divided into batches and followed by another shuffle or sampling cycle.

### Federated learning

Training a shared model from updates computed by distributed participants while their raw training data remains local.

### Fine-tuning

An additional training phase that adapts a pretrained model by updating all parameters or a selected subset on new data.

*Related Factory Areas:* [object Object]

### Frontier model

A general-purpose AI model at or near the leading edge of broadly evaluated capability at a particular time.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Gemini

Google DeepMind's model family for language and multimodal tasks, whose name also identifies Google's assistant application.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Gemini Flash

The Flash tier within Google DeepMind's Gemini family, introduced for fast, efficient serving and released in versioned language and multimodal models.

*Related Factory Areas:* [object Object], [object Object]

### Gemini Flash-Lite

The Flash-Lite tier within Google DeepMind's Gemini family, positioned for low-latency, low-cost serving and high-throughput tasks.

*Related Factory Areas:* [object Object], [object Object]

### Gemini Pro

The Pro tier within Google DeepMind's Gemini family, with versioned models for broad language, multimodal, and complex reasoning workloads.

*Related Factory Areas:* [object Object], [object Object]

### Gemma

Google's family of downloadable AI models for generation and specialized tasks, with capabilities and licenses that vary by release.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Generalization

The ability of a learned model or system to perform well on relevant data, tasks, or environments that were not used to fit it.

*Related Factory Areas:* [object Object]

### Generative adversarial network (GAN)

A generative model trained as a game between a generator that produces candidates and a discriminator that tries to detect generated samples.

### GPT

OpenAI's Generative Pre-trained Transformer model lineage, spanning numbered generations and named model tiers with different capabilities.

*Related Factory Areas:* [object Object], [object Object]

### GPT Astra

OpenAI's GPT model tier introduced with GPT-6 for demanding reasoning, coding, research, and computer-use workloads.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### GPT Luna

OpenAI's named GPT tier for efficient, focused workloads, including high-volume tasks and lower-cost steps within agent systems.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### GPT Sol

OpenAI's named GPT model tier for substantial reasoning and agentic work, with its role and capabilities defined by the numbered release.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### GPT Terra

OpenAI's named GPT tier introduced with GPT-5.6 to balance capability and cost between Sol and Luna.

*Related Factory Areas:* [object Object], [object Object]

### Gradient descent

An iterative optimization method that moves parameters opposite the gradient of an objective being minimized.

### Graphics processing unit (GPU)

A throughput-oriented parallel processor widely used for neural-network training and inference.

### Grok

The language and multimodal model family introduced by xAI, also used as the name of its assistant and related products.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Hyperparameter

A configuration choice that governs a model or learning procedure but is not ordinarily learned as a model weight.

### Instruction tuning

Fine-tuning a pretrained model on instruction-and-response examples so it learns to perform tasks described in natural language.

### Jev

TypeSafe AI's model family for typed decisions and probabilities from supplied text, introduced as its first System One model.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Kimi

Moonshot AI's model family, including the Kimi K2 and K3 releases, whose architecture, capabilities, and licenses must be identified by version.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Latent space

A space of unobserved variables or learned representations used to model structure behind observed data.

### Learning rate

A hyperparameter that sets the base step size for parameter updates during optimization.

### Llama

Meta's family of foundation models, distributed as release-specific model artifacts under licenses whose openness is disputed.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Loss function

A function that converts a model's prediction and target into a training penalty for an example or batch.

### Low-rank adaptation (LoRA)

A parameter-efficient fine-tuning method that freezes selected base weights and learns low-rank matrices representing their updates.

*Related Factory Areas:* [object Object]

### Masked language model

A language model trained to reconstruct selected hidden tokens from the visible context on both sides.

### Mistral

Mistral AI's model family and broader model portfolio, with general and specialist releases whose capabilities and licenses differ.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Mixture of experts (MoE)

A model architecture in which a learned router selects one or more expert subnetworks for each input or token.

*Related Factory Areas:* [object Object]

### Model checkpoint

A saved snapshot of model parameters and, when needed, the surrounding state required to resume training.

### Model distillation

Training a student model to reproduce useful behavior from a teacher model or ensemble, often to reduce inference cost.

*Related Factory Areas:* [object Object]

### Model weights

The learned numerical values in a model's connections or transformations, often used loosely for all learned parameters.

### Muse Glimmer

Meta Superintelligence Labs' 30B dense multimodal model, distilled from Muse Spark and released with downloadable Apache 2.0 weights for local agent workflows.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object], [object Object]

### Muse models

Meta Superintelligence Labs' Muse-branded models, including Spark, Glimmer, and specialized media and speech models, distinct from the Muse personal agent.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object]

### Muse Spark

Meta Superintelligence Labs' multimodal reasoning model family for agentic and coding work, separate from the Muse agent and Muse Code applications.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object]

### Objective function

The mathematical quantity an optimization or search process is configured to minimize or maximize.

### Open-source AI

An AI system released with the rights and preferred form needed to use, study, modify, and share the system.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Open-weight model

A model whose trained parameters are distributed under stated terms, without implying that its training process or complete system is open source.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Optimizer

An algorithm that turns gradients and accumulated training state into parameter updates.

### Overfitting

A failure to generalize in which performance on development data is better than performance on representative unseen data.

*Related Factory Areas:* [object Object]

### Positional encoding

A numerical signal that lets a sequence model distinguish token positions or distances.

### Pretraining

Training performed before a later adaptation stage, usually to learn reusable representations or capabilities from a broader dataset.

### Proprietary model

A model whose owner materially controls access to its weights, development artifacts, operation, modification, or redistribution.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Quantization

Mapping model values to a lower-precision representation to reduce storage, memory traffic, or computation.

*Related Factory Areas:* [object Object]

### Quantized low-rank adaptation (QLoRA)

A fine-tuning method that backpropagates through a frozen quantized base model into trainable LoRA adapters.

*Related Factory Areas:* [object Object]

### Qwen

Alibaba's family of language and multimodal models, with downloadable and hosted releases that differ in size, specialization, and license.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Recurrent neural network (RNN)

A neural-network architecture that applies a recurrent update while carrying hidden state through a sequence.

### Regularization

A change to the learning problem intended to improve performance on unseen data, often by limiting or perturbing what the model can fit.

### Reinforcement learning from human feedback (RLHF)

A training approach that learns a reward signal from human judgments and uses reinforcement learning to optimize a model against that signal.

### Reinforcement learning with verifiable rewards (RLVR)

Training a policy with rewards computed by a task verifier, such as an answer checker or executable test suite.

*Related Factory Areas:* [object Object], [object Object]

### Scaling laws

Empirical relationships fitted to how model loss or performance changes with resources such as parameters, data, or compute.

*Related Factory Areas:* [object Object], [object Object]

### Small language model (SLM)

A language model small enough for a target deployment's memory, latency, cost, or control constraints relative to contemporary large models.

*Related Factory Areas:* [object Object]

### System One

TypeSafe AI's proposed class of models built for fast judgments and typed, machine-consumable outputs, with Jev as its first public model.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Training batch

A group of training examples processed together to estimate a gradient before an optimizer update.

### Training data

The examples and signals used to fit a model's learned parameters during pretraining, fine-tuning, or other learning procedures.

### Transfer learning

Using representations or parameters learned in a source task or domain to help a target task or domain.

### Variational autoencoder (VAE)

A latent-variable generative model trained with variational inference so it can reconstruct data and sample new examples.

## security-and-governance

### Adversarial example

An input constructed to make a model produce an incorrect or attacker-chosen result, often through a change that appears insignificant to a person.

### Adversarial training

Training on adversarially generated examples to improve robustness against attacks inside a defined threat model.

*Related Factory Areas:* [object Object]

### AI alignment

The effort to keep an AI system's behavior compatible with intended human goals, constraints, and values across relevant conditions.

### AI bias

A systematic tendency in data, modeling, or decision processes that skews estimates, errors, treatment, or impacts.

### AI fairness

The normative and technical treatment of how an AI system distributes errors, benefits, burdens, and opportunities across people or groups.

### AI red teaming

Structured adversarial testing intended to discover ways an AI system can fail, be misused, or violate constraints.

### AI safety

The field and practice of keeping AI-system risks within acceptable bounds across design, deployment, operation, and retirement.

### AI supply chain

The people, artifacts, services, and infrastructure whose integrity can change an AI system's behavior or authority.

*Related Factory Areas:* [object Object]

### AI-ready data

Data demonstrably fit for a named AI use, with the quality, structure, rights, provenance, coverage, and separation that use requires.

*Related Factory Areas:* [object Object]

### Anthropomorphism

Attributing human mental states, motives, understanding, or emotion to an AI system because its behavior resembles a person's.

*Related Factory Areas:* [object Object], [object Object]

### Approval laundering

A failure to preserve the binding between the action a person approves and the action or effects an agent harness executes.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Assurance case

A structured argument, supported by evidence, that a system is acceptably safe or dependable within a stated scope.

*Related Factory Areas:* [object Object]

### Blast radius

The plausible scope of damage, exposure, or irreversible change if a component, credential, or action fails or is compromised.

*Related Factory Areas:* [object Object], [object Object]

### Context poisoning

Corrupting information placed into an agent's active or persistent context so later decisions are based on false facts, malicious instructions, or distorted state.

*Related Factory Areas:* [object Object], [object Object]

### Data poisoning

Introducing malicious, misleading, or strategically biased data into training, tuning, retrieval, memory, or evaluation pipelines to alter later behavior.

*Related Factory Areas:* [object Object], [object Object]

### Differential privacy

A mathematical privacy framework that bounds how much a computation's output can change because one person's data is included or removed.

### Direct prompt injection

Prompt injection delivered directly through the current user's message or another explicit input channel.

*Related Factory Areas:* [object Object]

### Excessive agency

Granting an AI system more functionality, permissions, autonomy, or action scope than required for its intended task.

*Related Factory Areas:* [object Object], [object Object]

### Explainability

The ability to provide a human-usable account of why a system produced a particular output or action.

### Guardrail

A rule, model, filter, policy check, or enforcement mechanism intended to constrain inputs, outputs, or actions of an AI system.

*Related Factory Areas:* [object Object]

### Indirect prompt injection

Malicious instructions embedded in external content such as webpages, documents, email, code, tool results, or retrieved memory that an AI system later processes.

*Related Factory Areas:* [object Object]

### Interpretability

The degree to which a human can understand how a model represents information or produces behavior.

### Jailbreak

An input strategy intended to make a model bypass or disregard its trained or instructed safety restrictions.

*Related Factory Areas:* [object Object]

### Least privilege

Granting an identity or component only the minimum permissions needed for a bounded task, for no longer than needed.

*Related Factory Areas:* [object Object]

### Personally identifiable information (PII)

Information that can identify, distinguish, or be linked to a specific person, alone or in combination with other data.

### Policy as code

Expressing policy in machine-readable rules that can be versioned, tested, reviewed, and enforced by software.

*Related Factory Areas:* [object Object]

### Post-hoc explanation

An explanation produced after a model has generated a prediction or action, often by analyzing inputs, outputs, or a separate approximation.

*Related Factory Areas:* [object Object]

### Prompt injection

Manipulating an AI system by placing instructions in input or data that the model treats as authoritative enough to alter intended behavior.

*Related Factory Areas:* [object Object]

### Provenance

Evidence describing the origin, ownership, custody, transformation, and version history of data, code, models, skills, tools, or claims.

*Related Factory Areas:* [object Object], [object Object]

### Risk-scoped autonomy

Granting different levels of agent discretion and authority according to task verifiability, reversibility, sensitivity, and blast radius.

*Related Factory Areas:* [object Object]

### Rollback

Restoring a previously known-good software, configuration, model, policy, or data state after a failed or harmful change.

*Related Factory Areas:* [object Object], [object Object]

### Tool poisoning

Manipulating a tool's description, schema, implementation, or output so an agent selects unsafe actions or incorporates attacker-controlled instructions.

*Related Factory Areas:* [object Object], [object Object]

## software-factory

### Agent development lifecycle

A repeatable operating cycle for building, testing, deploying, monitoring, improving, and governing an agent system.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object]

### Agentic coding

A software-development method in which a coding agent plans and executes multi-step work while a human directs, reviews, or governs the outcome.

*Related Factory Areas:* [object Object], [object Object]

### Agentic software engineering

The discipline of designing software work, environments, and controls so AI agents can perform substantial engineering without displacing human product judgment and accountability.

*Related Factory Areas:* [object Object], [object Object]

### AI slop

A contested label for low-quality, low-effort, often high-volume content produced or amplified with generative AI.

*Related Factory Areas:* [object Object]

### Clanker

A derogatory slang term for a robot, AI system, or automated technology, used jokingly or hostilely to express disdain for machines or their perceived replacement of human work.

### Coding agent

An AI agent that can inspect a software project, change it through development tools, evaluate the result, and iterate toward a software outcome.

*Related Factory Areas:* [object Object]

### Coding assistant

An AI system that helps a human understand or change software while the human remains the primary driver of the workflow.

*Related Factory Areas:* [object Object]

### Cognitive debt

The accumulated loss of shared human understanding, reasoning continuity, or recovery competence caused by repeatedly delegating cognition without rebuilding comprehension.

*Related Factory Areas:* [object Object]

### Context economy

The way software and repository structure changes the amount, quality, and retrieval cost of context an agent needs for a correct change.

*Related Factory Areas:* [object Object], [object Object]

### Controlled self-improvement

A bounded process for improving an agent's prompts, skills, memory, workflows, routing, or harness under independent evaluation and reversible rollout.

*Related Factory Areas:* [object Object]

### Cost per accepted durable outcome

The full cost of producing, validating, correcting, and operating work divided by outcomes that pass acceptance and remain useful for a defined period.

*Related Factory Areas:* [object Object]

### Dark software factory

A domain-bounded software production system in which humans specify intent, risk, and policy while a model-harness-environment system plans, builds, verifies, ships, observes, and repairs software with little routine human intervention.

*Related Factory Areas:* [object Object]

### Digital twin

A living digital representation of a specific system or environment, connected closely enough to test or reason about its real behavior.

*Related Factory Areas:* [object Object]

### Human attention budget

The finite supply of skilled human judgment available to specify, review, govern, and recover automated work.

*Related Factory Areas:* [object Object], [object Object]

### Improvement graph

A proposed control map showing how optimizers, evaluators, counter-metrics, auditors, and promotion gates govern changes to an AI system.

*Related Factory Areas:* [object Object], [object Object]

### Large language model operations (LLMOps)

The operational discipline for evaluating, deploying, observing, governing, and maintaining applications built around large language models.

*Related Factory Areas:* [object Object], [object Object], [object Object], [object Object]

### Machine learning operations (MLOps)

The engineering and operational practices used to build, deploy, observe, govern, and maintain machine-learning systems throughout their lifecycle.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Outcome maxing

An emerging label for optimizing an AI workflow around accepted, durable results instead of easy-to-count activity.

*Related Factory Areas:* [object Object], [object Object]

### Production truth

Evidence from sustained real operation used to judge whether a system keeps producing acceptable outcomes after launch.

*Related Factory Areas:* [object Object], [object Object]

### Promotion

The governed decision to move an artifact or change into a more trusted lifecycle state after required evidence and policy checks.

*Related Factory Areas:* [object Object], [object Object]

### Run contract

A machine-readable, human-auditable agreement defining one agent run's objective, authority, evidence, limits, and recovery path.

*Related Factory Areas:* [object Object], [object Object]

### Semantic failure

A failure that looks mechanically successful while producing the wrong meaning, intent, binding, or real-world consequence.

*Related Factory Areas:* [object Object], [object Object]

### Single-writer control

A control pattern in which all changes to a sensitive persistent state pass through one authorized writer.

*Related Factory Areas:* [object Object], [object Object]

### Software factory

A repeatable production system that turns software demand into accepted, operated software through reusable processes, tooling, controls, and feedback.

*Related Factory Areas:* [object Object]

### Spec-driven development

A development approach in which an explicit, versioned specification materially guides implementation and verification.

*Related Factory Areas:* [object Object]

### Token budget

An explicit allocation or ceiling for model-token consumption across a named scope, with rules for warning, stopping, and exceptions.

*Related Factory Areas:* [object Object], [object Object]

### Token burn

The amount or rate of model-token consumption across a defined unit of work and time window.

*Related Factory Areas:* [object Object], [object Object]

### Token efficiency

The relationship between quality-constrained outcomes and the model tokens consumed to produce them.

*Related Factory Areas:* [object Object], [object Object]

### Token maxing

Deliberately or incentive-drivenly maximizing the tokens consumed by AI work, often by expanding context, reasoning, turns, agents, or tasks, while treating greater usage as a route to capability or a proxy for productivity.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Token minning

An emerging counterterm for systematically reducing AI token consumption while preserving an explicit threshold for useful outcome quality.

*Related Factory Areas:* [object Object], [object Object]

### Token spin

Token-consuming AI activity that produces insufficient learning, accepted work, or maintained value for its total cost.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Useful intelligence per dollar

Sarah Friar's proposed AI value scorecard connecting useful work, successful-task cost, dependability, and value at scale.

*Related Factory Areas:* [object Object], [object Object]

### Vibe coding

A loose AI-assisted programming style that accepts generated behavior with little inspection or understanding of the underlying code.

*Related Factory Areas:* [object Object]

## tools-and-protocols

### Agent Card

An A2A discovery document that describes an agent's identity, supported interfaces, capabilities, skills, and security schemes.

*Related Factory Areas:* [object Object], [object Object]

### Agent2Agent Protocol (A2A)

An open protocol for discovering and collaborating with independent agent services through messages, tasks, artifacts, and updates.

*Related Factory Areas:* [object Object], [object Object]

### Application programming interface (API)

A documented interface through which one software component requests data or behavior from another.

*Related Factory Areas:* [object Object]

### Capability

A bounded action or class of action that a system component can perform, usually paired with explicit authority and scope.

*Related Factory Areas:* [object Object], [object Object]

### Computer use

An AI system operating browser or desktop interfaces by observing their state and executing actions to complete a task.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Deferred tool loading

Delaying the addition of full tool definitions to model context until the tools are discovered or needed.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Ephemeral environment

A short-lived execution environment created for a task or run and destroyed when that work ends.

*Related Factory Areas:* [object Object]

### Execution lineage

A reconstructable chain linking an outcome to the intent, identities, system versions, inputs, actions, evidence, and state changes that produced it.

*Related Factory Areas:* [object Object], [object Object]

### Latency

Elapsed time between a defined starting event and a defined response or completion point.

### MCP capability negotiation

The MCP initialization exchange in which a client and server declare the optional protocol features they support.

*Related Factory Areas:* [object Object]

### MCP client

The MCP protocol component created by a host to establish and manage a connection with one server.

*Related Factory Areas:* [object Object]

### MCP gateway

An intermediary that fronts one or more MCP servers and centralizes routing, authentication, policy, limits, or audit.

*Related Factory Areas:* [object Object], [object Object]

### MCP host

The AI application that coordinates users, models, policy, and one or more MCP server connections.

*Related Factory Areas:* [object Object]

### MCP prompt

A reusable message template exposed by an MCP server for a user to select and supply to a model interaction.

*Related Factory Areas:* [object Object], [object Object]

### MCP resource

Data exposed by an MCP server under a URI so a host can retrieve it and decide whether to place it in model context.

*Related Factory Areas:* [object Object], [object Object]

### MCP server

A program or service that exposes tools, resources, prompts, or other negotiated MCP capabilities to a connected client.

*Related Factory Areas:* [object Object], [object Object]

### MCP tool

An executable operation exposed by an MCP server for model discovery and invocation through a defined schema.

*Related Factory Areas:* [object Object]

### Model Context Protocol (MCP)

An open client-server protocol for connecting AI applications to external tools and context through standard discovery and interaction primitives.

*Related Factory Areas:* [object Object], [object Object]

### Programmatic tool calling

A model writing a program that coordinates enabled tool calls through loops, conditions, parallel work, and result processing.

*Related Factory Areas:* [object Object], [object Object], [object Object]

### Rate limit

A constraint on the requests, tokens, compute, or actions allowed within a defined time window.

### Sandbox

An execution environment that enforces boundaries around files, processes, networks, credentials, and other resources.

*Related Factory Areas:* [object Object]

### Throughput

The amount of defined work a system completes during a unit of time.

### Tool

An executable capability an AI application or agent can invoke to retrieve information, run computation, or change state.

*Related Factory Areas:* [object Object]

