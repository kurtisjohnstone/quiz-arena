export type Question = {
  prompt: string;
  answers: string[];
  correctIndex: number;
};

export const QUESTIONS: Question[] = [
  {
    prompt: "Which planet is nicknamed the Red Planet?",
    answers: ["Venus", "Mars", "Jupiter", "Saturn"],
    correctIndex: 1,
  },
  {
    prompt: "How many hearts does an octopus have?",
    answers: ["1", "2", "3", "8"],
    correctIndex: 2,
  },
  {
    prompt: "Which band released the song 'Bohemian Rhapsody'?",
    answers: ["The Beatles", "Queen", "Led Zeppelin", "Pink Floyd"],
    correctIndex: 1,
  },
  {
    prompt: "Which letter doesn't appear in any U.S. state name?",
    answers: ["J", "Q", "X", "Z"],
    correctIndex: 1,
  },
  {
    prompt: "In what year did the first iPhone launch?",
    answers: ["2005", "2007", "2009", "2010"],
    correctIndex: 1,
  },
  {
    prompt: "What element has the chemical symbol Au?",
    answers: ["Silver", "Gold", "Aluminium", "Argon"],
    correctIndex: 1,
  },
  {
    prompt: "What is the largest mammal on Earth?",
    answers: ["African elephant", "Blue whale", "Giraffe", "Polar bear"],
    correctIndex: 1,
  },
  {
    prompt: "Who painted the Mona Lisa?",
    answers: ["Michelangelo", "Vincent van Gogh", "Leonardo da Vinci", "Pablo Picasso"],
    correctIndex: 2,
  },
  {
    prompt: "In chess, which piece can only move diagonally?",
    answers: ["Rook", "Knight", "Bishop", "Queen"],
    correctIndex: 2,
  },
  {
    prompt: "What is the capital of Australia?",
    answers: ["Sydney", "Melbourne", "Canberra", "Perth"],
    correctIndex: 2,
  },
  {
    prompt: "What is the fastest land animal?",
    answers: ["Lion", "Cheetah", "Gazelle", "Greyhound"],
    correctIndex: 1,
  },
  {
    prompt: "Who wrote the novel '1984'?",
    answers: ["Aldous Huxley", "George Orwell", "Ray Bradbury", "H. G. Wells"],
    correctIndex: 1,
  },
  {
    prompt: "What is the national animal of Scotland?",
    answers: ["Red deer", "Highland cow", "Golden eagle", "Unicorn"],
    correctIndex: 3,
  },
];
